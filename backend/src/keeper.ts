// The keeper watches every open cover: it stops selling before the price reaches the barrier, records
// the touch with its source and publishes it on chain, closes the house's liquidity before expiry, resolves
// the market after expiry, and redeems the house's tokens. pm-AMM only lets the creator resolve, and only
// after endTs.
import type { Connection, Keypair } from "@solana/web3.js";
import { PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction } from "@solana/web3.js";
import type { PmAmmClient } from "@pm-amm/sdk";
import type { CoverRecord, CoverStore, PricePoint } from "./covers.js";
import { withdrawAll } from "./market.js";
import { markPrice } from "./phoenix.js";
import { loadReplay, replayLowBetween } from "./replay.js";
import { explorerTx } from "./config.js";
import { buildClaimTx } from "./tx.js";
import { reportTouch, resolveCover } from "./program.js";

export const FREEZE_BUFFER = 0.015; // stop selling once the price is within 1.5% of the barrier
export const CLOSE_BEFORE_END_SECS = 25;
const TICK_MS = 1_000; // a replay plays ~1.2 recorded minutes per second, so check often
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const MEMO_TRIES = 3;

export function replayPlayMs(cover: CoverRecord): number {
  return (cover.endTs - CLOSE_BEFORE_END_SECS - 10) * 1000 - cover.createdAt;
}

// What the keeper does with one price reading of an open cover: whether this reading is the touch, and
// whether to pull the house's liquidity now (near the barrier, or close to expiry). No chain calls, so it
// can be tested on its own.
export function assess(
  cover: Pick<CoverRecord, "level" | "endTs" | "touch" | "frozen">,
  price: number,
  nowSecs: number,
): { touched: boolean; freeze: "near-barrier" | "closing" | null } {
  const touched = !cover.touch && price <= cover.level;
  const nearBarrier = price <= cover.level * (1 + FREEZE_BUFFER);
  const closing = nowSecs >= cover.endTs - CLOSE_BEFORE_END_SECS;
  const freeze = cover.frozen ? null : nearBarrier ? "near-barrier" : closing ? "closing" : null;
  return { touched, freeze };
}

// The text of the memo that publishes a touch. It does not prove the price; it fixes on chain, before the
// market can be resolved, when the keeper saw the touch, at what price and from which source.
export function touchMemo(cover: Pick<CoverRecord, "market" | "level">, touch: PricePoint): string {
  return `mecha touch market=${cover.market} price=${touch.price} level=${cover.level} at=${new Date(touch.at).toISOString()} source=${touch.source}`;
}

export async function publishMemo(connection: Connection, house: Keypair, text: string): Promise<string> {
  const ix = new TransactionInstruction({
    programId: MEMO_PROGRAM,
    keys: [{ pubkey: house.publicKey, isSigner: true, isWritable: false }],
    data: Buffer.from(text, "utf8"),
  });
  return sendAndConfirmTransaction(connection, new Transaction().add(ix), [house]);
}

async function referencePrice(cover: CoverRecord, now: number): Promise<PricePoint> {
  if (cover.mode === "replay") {
    const path = loadReplay(cover.replay!);
    // The lowest candle played since the previous check, so a slow tick cannot step over the wick.
    const p = replayLowBetween(path, cover.createdAt, replayPlayMs(cover), cover.checkedAt ?? cover.createdAt, now);
    cover.checkedAt = now;
    return { at: now, price: p.price, source: `replay: ${path.source}, ${new Date(p.originalTime).toISOString()}` };
  }
  const mark = await markPrice("SOL");
  return { at: now, price: mark, source: "Phoenix SOL mark price (perp-api.phoenix.trade)" };
}

export function startKeeper(
  client: PmAmmClient,
  connection: Connection,
  house: Keypair,
  store: CoverStore,
  { sandboxTrader = null, log = console.log }: { sandboxTrader?: Keypair | null; log?: (msg: string) => void } = {},
) {
  let busy = false;
  const claimTries = new Map<string, number>();

  async function step(cover: CoverRecord) {
    const now = Date.now();
    const nowSecs = now / 1000;
    const market = new PublicKey(cover.market);

    // A cover opened through Mecha's program pays only if the touch is recorded there before the end, so that
    // report comes first, retried on every tick until it lands or the market ends.
    if (cover.program && cover.touch && !cover.touchReportTx && nowSecs < cover.endTs) {
      cover.touchReportTries = (cover.touchReportTries ?? 0) + 1;
      try {
        cover.touchReportTx = explorerTx(await reportTouch(connection, house, market, cover.touch.price, cover.touch.at));
        log(`[keeper] touch of ${cover.market} recorded in the cover program`);
      } catch (e) {
        const msg = String((e as Error).message);
        // 0x5 is AlreadyTouched: recorded before a restart, so there is nothing left to do.
        if (/custom program error: 0x5\b/.test(msg)) cover.touchReportTx = "already recorded";
        else log(`[keeper] could not record the touch of ${cover.market}: ${msg.slice(0, 120)}`);
      }
      store.put(cover);
      return;
    }

    // Publish a recorded touch on chain, retrying on the next ticks if the RPC drops it. It goes out on the
    // tick after the touch, so pulling the house's liquidity comes first.
    if (cover.touch && !cover.touch.tx && (cover.touch.memoTries ?? 0) < MEMO_TRIES) {
      cover.touch.memoTries = (cover.touch.memoTries ?? 0) + 1;
      try {
        cover.touch.tx = explorerTx(await publishMemo(connection, house, touchMemo(cover, cover.touch)));
        log(`[keeper] touch of ${cover.market} published on chain`);
      } catch (e) {
        log(`[keeper] could not publish the touch of ${cover.market}: ${String((e as Error).message).slice(0, 120)}`);
      }
      store.put(cover);
    }

    if (!cover.resolved && nowSecs < cover.endTs) {
      const point = await referencePrice(cover, now);
      if (!cover.lowest || point.price < cover.lowest.price) cover.lowest = point;
      const { touched, freeze } = assess(cover, point.price, nowSecs);
      if (touched) {
        cover.touch = point;
        log(`[keeper] TOUCH ${cover.market} ${point.price} <= ${cover.level} (${point.source})`);
      }
      if (freeze) {
        const sig = await withdrawAll(client, market, house.publicKey);
        cover.frozen = { ...point, tx: sig && explorerTx(sig), reason: freeze };
        log(`[keeper] froze ${cover.market} (${freeze}) at ${point.price}`);
      }
      store.put(cover);
      return;
    }

    if (!cover.resolved && nowSecs >= cover.endTs + 2) {
      // A resolution can land on chain without being recorded here (the process stopped right after
      // sending it). Read the market first, so the keeper records it and moves on to settling instead of
      // failing with MarketAlreadyResolved on every tick. On chain, winningSide 1 is YES and 2 is NO.
      const onChain = await client.fetchMarket(market);
      if (onChain?.resolved) {
        const side = onChain.winningSide === 1 ? "yes" : "no";
        cover.resolved = { side, at: now };
        log(`[keeper] found ${cover.market} already resolved ${side.toUpperCase()} on chain`);
        store.put(cover);
        return;
      }
      if (cover.program) {
        // The program picks the side from the touch it recorded; the house cannot choose it.
        const sig = await resolveCover(connection, house, market);
        const after = await client.fetchMarket(market);
        const side = after?.winningSide === 1 ? "yes" : "no";
        cover.resolved = { side, tx: explorerTx(sig), at: now };
        log(`[keeper] the cover program resolved ${cover.market} ${side.toUpperCase()}`);
        store.put(cover);
        return;
      }
      const side = cover.touch ? "yes" : "no";
      const sig = await client.send.resolveMarket(market, side);
      cover.resolved = { side, tx: explorerTx(sig), at: now };
      log(`[keeper] resolved ${cover.market} ${side.toUpperCase()}`);
      store.put(cover);
      return;
    }

    // A cover bought for the judges' page is claimed by the server's test wallet as soon as it pays, so the
    // cycle ends on chain even if nobody is watching.
    const tries = claimTries.get(cover.market) ?? 0;
    if (cover.resolved?.side === "yes" && cover.sandbox && !cover.claimTx && sandboxTrader && tries < 3) {
      claimTries.set(cover.market, tries + 1);
      try {
        const tx = Transaction.from(Buffer.from(await buildClaimTx(connection, client, market, sandboxTrader.publicKey), "base64"));
        tx.partialSign(sandboxTrader);
        const sig = await connection.sendRawTransaction(tx.serialize());
        await connection.confirmTransaction(sig, "confirmed");
        cover.claimTx = explorerTx(sig);
        log(`[keeper] sandbox cover ${cover.market} claimed`);
      } catch (e) {
        log(`[keeper] sandbox claim of ${cover.market} failed: ${String((e as Error).message).slice(0, 120)}`);
      }
      store.put(cover);
      return;
    }

    if (cover.resolved && !cover.houseSettleTx) {
      try {
        cover.houseSettleTx = explorerTx(await client.send.claimWinnings(market));
      } catch (e) {
        cover.houseSettleTx = `nothing to redeem: ${String((e as Error).message).slice(0, 80)}`;
      }
      store.put(cover);
    }
  }

  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      for (const cover of store.all()) {
        if (cover.resolved && cover.houseSettleTx) continue;
        try {
          await step(cover);
        } catch (e) {
          log(`[keeper] ${cover.market}: ${String((e as Error).message).slice(0, 160)}`);
        }
      }
    } finally {
      busy = false;
    }
  }, TICK_MS);
  return () => clearInterval(timer);
}
