// The keeper watches every open cover: it stops selling before the price reaches the barrier, records
// the touch with its source, closes the house's liquidity before expiry, resolves the market after
// expiry, and redeems the house's tokens. pm-AMM only lets the creator resolve, and only after endTs.
import type { Keypair } from "@solana/web3.js";
import { PublicKey } from "@solana/web3.js";
import type { PmAmmClient } from "@pm-amm/sdk";
import type { CoverRecord, CoverStore, PricePoint } from "./covers.js";
import { withdrawAll } from "./market.js";
import { markPrice } from "./phoenix.js";
import { loadReplay, replayPriceAt } from "./replay.js";
import { explorerTx } from "./config.js";

export const FREEZE_BUFFER = 0.015; // stop selling once the price is within 1.5% of the barrier
const CLOSE_BEFORE_END_SECS = 25;
const TICK_MS = 1_000; // a replay plays ~1.2 recorded minutes per second, so check often

export function replayPlayMs(cover: CoverRecord): number {
  return (cover.endTs - CLOSE_BEFORE_END_SECS - 10) * 1000 - cover.createdAt;
}

async function referencePrice(cover: CoverRecord, now: number): Promise<PricePoint> {
  if (cover.mode === "replay") {
    const path = loadReplay(cover.replay!);
    const p = replayPriceAt(path, cover.createdAt, replayPlayMs(cover), now);
    return { at: now, price: p.price, source: `replay: ${path.source}, ${new Date(p.originalTime).toISOString()}` };
  }
  const mark = await markPrice("SOL");
  return { at: now, price: mark, source: "Phoenix SOL mark price (perp-api.phoenix.trade)" };
}

export function startKeeper(client: PmAmmClient, house: Keypair, store: CoverStore, log = console.log) {
  let busy = false;

  async function step(cover: CoverRecord) {
    const now = Date.now();
    const nowSecs = now / 1000;
    const market = new PublicKey(cover.market);

    if (!cover.resolved && nowSecs < cover.endTs) {
      const point = await referencePrice(cover, now);
      if (!cover.lowest || point.price < cover.lowest.price) cover.lowest = point;
      if (!cover.touch && point.price <= cover.level) {
        cover.touch = point;
        log(`[keeper] TOUCH ${cover.market} ${point.price} <= ${cover.level} (${point.source})`);
      }
      const nearBarrier = point.price <= cover.level * (1 + FREEZE_BUFFER);
      const closing = nowSecs >= cover.endTs - CLOSE_BEFORE_END_SECS;
      if (!cover.frozen && (nearBarrier || closing)) {
        const sig = await withdrawAll(client, market, house.publicKey);
        cover.frozen = { ...point, tx: sig && explorerTx(sig), reason: nearBarrier ? "near-barrier" : "closing" };
        log(`[keeper] froze ${cover.market} (${cover.frozen.reason}) at ${point.price}`);
      }
      store.put(cover);
      return;
    }

    if (!cover.resolved && nowSecs >= cover.endTs + 2) {
      const side = cover.touch ? "yes" : "no";
      const sig = await client.send.resolveMarket(market, side);
      cover.resolved = { side, tx: explorerTx(sig), at: now };
      log(`[keeper] resolved ${cover.market} ${side.toUpperCase()}`);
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
