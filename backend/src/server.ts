// Mecha API for the Android app (devnet). The house keypair creates and funds cover markets and runs the
// keeper; the trader's wallet only signs the buy and claim transactions this server returns, on the phone.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { i80f48ToNumber } from "@pm-amm/sdk/math";
import { devnetClient, explorerTx, loadKeypair, MUSDC_FAUCET } from "./config.js";
import { type Candle, fetchHourlyCandles } from "./history.js";
import { estimatePrice } from "./pricing.js";
import { MIN_SEED_PRICE, quoteCover, seededPool } from "./amm.js";
import { liveQuote, poolPrice, poolStateAt, pushDownTo } from "./market.js";
import { markPrice, traderAccount } from "./phoenix.js";
import { buildBuyCoverTx, buildClaimTx } from "./tx.js";
import { CoverStore, type CoverRecord } from "./covers.js";
import { FREEZE_BUFFER, startKeeper } from "./keeper.js";
import { loadReplay, type ReplayPath } from "./replay.js";

const PORT = Number(process.env.MECHA_PORT ?? 8787);
const POOL_MULTIPLE = 10;
const REPLAY_DURATION_SECS = 420;
// Time allowed to approve the buy in the wallet: the premium is quoted on the pool as it will be then.
const SIGNING_SECS = 60;
const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const { connection, client } = devnetClient(house);
const store = new CoverStore();

let candles: Candle[] = [];
let candlesAt = 0;
async function solCandles(): Promise<Candle[]> {
  if (Date.now() - candlesAt > 3_600_000) {
    // A few days over a year, so a replay from last week still gets a full year before it.
    candles = await fetchHourlyCandles("SOLUSDT", 372);
    candlesAt = Date.now();
  }
  return candles;
}

const YEAR_MS = 365 * 24 * 3_600_000;
// The year of hourly candles a cover is priced on. A live cover uses the year to now. A replay is priced as it
// would have been when its position opened, on the year before the replay starts, so the demo's premium is the
// one a trader would have seen that morning and does not move with today's market.
async function pricingCandles(replay: ReplayPath | null): Promise<Candle[]> {
  const end = replay ? Date.parse(replay.start) : Date.now();
  return (await solCandles()).filter((c) => c.openTime < end && c.openTime >= end - YEAR_MS);
}

async function readJson(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*" });
  res.end(JSON.stringify(body, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
}

function required(url: URL, key: string): string {
  const v = url.searchParams.get(key);
  if (!v) throw Object.assign(new Error(`missing ${key}`), { status: 400 });
  return v;
}

// The public devnet RPC drops a request now and then ("fetch failed"). Reads retry a few times before failing,
// so one dropped request does not hide a trader's cover or claim button.
async function withRetry<T>(read: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await read();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 400 * i));
    }
  }
}

// A wallet with no token account for the mint holds 0; any other failure is retried, then reported.
async function tokenBalance(owner: PublicKey, mint: PublicKey): Promise<number> {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  return withRetry(async () => {
    try {
      return Number((await connection.getTokenAccountBalance(ata)).value.uiAmount ?? 0);
    } catch (e) {
      if (/could not find account|Invalid param/i.test(String((e as Error).message))) return 0;
      throw e;
    }
  });
}

async function marketStatus(cover: CoverRecord) {
  const m = await withRetry(() => client.fetchMarket(new PublicKey(cover.market)));
  const pool = m ? poolStateAt(m, Date.now() / 1000) : null;
  // What the trader holds now: YES tokens before a claim, none after.
  const traderYes = m ? await tokenBalance(new PublicKey(cover.trader), m.yesMint) : 0;
  return {
    ...cover,
    traderYes,
    freezeLevel: +(cover.level * (1 + FREEZE_BUFFER)).toFixed(4),
    chain: m && {
      resolved: m.resolved,
      winningSide: m.winningSide,
      endTs: Number(m.endTs.toString()),
      poolPrice: pool && pool.lEff > 0 && (pool.reserveYes > 0 || pool.reserveNo > 0) ? poolPrice(pool) : null,
      totalLpShares: i80f48ToNumber(BigInt(m.totalLpShares.toString())),
    },
  };
}

type Handler = (url: URL, req: IncomingMessage) => Promise<unknown>;

const routes: Record<string, Handler> = {
  "GET /health": async () => ({ ok: true, house: house.publicKey.toBase58(), covers: store.all().length }),

  // Phoenix account by wallet, read-only, plus the current SOL mark.
  "GET /phoenix": async (url) => ({ mark: await markPrice("SOL"), ...(await traderAccount(required(url, "authority"))) }),

  // Price of a cover: distance below the current mark, window in hours, payout in mUSDC.
  "GET /quote": async (url) => {
    const distance = Number(required(url, "distance"));
    const hours = Number(url.searchParams.get("hours") ?? 8);
    const payout = Number(url.searchParams.get("payout") ?? 20);
    const replay = url.searchParams.get("mode") === "replay" ? loadReplay(url.searchParams.get("replay") ?? "sol-2026-12-03") : null;
    const price = estimatePrice(await pricingCandles(replay), { distance, hours });
    const q = quoteCover(seededPool(payout * POOL_MULTIPLE, price.quotedProbability), payout, price.quotedProbability);
    return { mark: await markPrice("SOL"), ...price, hours, payout, premium: q.premium, effectivePrice: q.effectivePrice };
  },

  // Candles for the app's chart. replay: the recorded wick in 10-minute candles; live: the last 24 hourly candles.
  "GET /chart": async (url) => {
    if (url.searchParams.get("mode") === "replay") {
      const p = loadReplay(url.searchParams.get("name") ?? "sol-2026-12-03");
      const per = 10;
      const candles = [];
      for (let i = 0; i < p.candles.length; i += per) {
        const g = p.candles.slice(i, i + per);
        candles.push({
          t: g[0]![0]!,
          o: g[0]![1]!,
          h: Math.max(...g.map((c) => c[2]!)),
          l: Math.min(...g.map((c) => c[3]!)),
          c: g[g.length - 1]![4]!,
        });
      }
      return { mode: "replay", source: p.source, minutesPerCandle: per, candles };
    }
    const recent = (await solCandles()).slice(-24);
    return {
      mode: "live",
      source: "Binance SOLUSDT 1h candles",
      minutesPerCandle: 60,
      candles: recent.map((c) => ({ t: c.openTime, o: c.open, h: c.high, l: c.low, c: c.close })),
    };
  },

  // Replays available, with their real window.
  "GET /replays": async () => {
    const p = loadReplay("sol-2026-12-03");
    return [{ name: p.name, source: p.source, start: p.start, open: p.open, low: p.low, lowAt: p.lowAt, close: p.close }];
  },

  // Opens a cover market for the trader and returns the unsigned buy transaction to sign.
  // mode "replay" plays a recorded wick over ~7 minutes instead of watching the live Phoenix mark.
  "POST /cover": async (_url, req) => {
    const body = await readJson(req);
    const trader = new PublicKey(body.trader);
    const distance = Number(body.distance);
    const hours = Number(body.hours ?? 8);
    const payout = Number(body.payout ?? 20);
    const mode: "live" | "replay" = body.mode === "replay" ? "replay" : "live";
    if (!(distance > 0 && distance < 0.5)) throw Object.assign(new Error("distance must be between 0 and 0.5"), { status: 400 });
    if (!(payout > 0 && payout <= 100)) throw Object.assign(new Error("payout must be between 0 and 100 mUSDC"), { status: 400 });

    const replay = mode === "replay" ? loadReplay(String(body.replay ?? "sol-2026-12-03")) : null;
    const startPrice = replay ? replay.open : await markPrice("SOL");
    const level = +(startPrice * (1 - distance)).toFixed(4);
    const price = estimatePrice(await pricingCandles(replay), { distance, hours });
    const durationSecs = mode === "replay" ? REPLAY_DURATION_SECS : Math.round(Number(body.durationSecs ?? hours * 3600));

    const created = await client.send.createMarket({
      name: `SOL<=${level.toFixed(2)} ${mode === "replay" ? "replay" : `${hours}h`}`,
      durationSecs,
      initialPriceBps: Math.round(Math.max(price.quotedProbability, MIN_SEED_PRICE) * 10_000),
      depositUsdc: payout * POOL_MULTIPLE,
    });
    const market = new PublicKey(created.marketPda);
    const push = await pushDownTo(client, market, price.quotedProbability);
    const q = await liveQuote(client, market, payout, SIGNING_SECS);
    const premiumMicro = Math.ceil(q.premium * 1e6);
    const tx = await buildBuyCoverTx(connection, client, market, trader, premiumMicro, Math.floor(payout * 0.99 * 1e6));
    const m = (await client.fetchMarket(market))!;

    const cover: CoverRecord = {
      market: created.marketPda,
      trader: trader.toBase58(),
      mode,
      replay: replay?.name,
      level,
      startPrice,
      hours,
      payout,
      premium: premiumMicro / 1e6,
      quotedProbability: price.quotedProbability,
      createdAt: Date.now(),
      endTs: Number(m.endTs.toString()),
    };
    store.put(cover);
    return {
      cover,
      fairProbability: price.fairProbability,
      createTx: explorerTx(created.signature),
      pushDownTx: push && explorerTx(push.sig),
      transaction: tx,
    };
  },

  // The app reports the signature of the buy it signed.
  "POST /cover/bought": async (_url, req) => {
    const { market, signature } = await readJson(req);
    const cover = store.get(String(market));
    if (!cover) throw Object.assign(new Error("unknown market"), { status: 404 });
    cover.buyTx = explorerTx(String(signature));
    store.put(cover);
    return cover;
  },

  "GET /cover": async (url) => {
    const cover = store.get(required(url, "market"));
    if (!cover) throw Object.assign(new Error("unknown market"), { status: 404 });
    return marketStatus(cover);
  },

  "GET /covers": async (url) => {
    const trader = required(url, "trader");
    const mine = store.all().filter((c) => c.trader === trader).sort((a, b) => b.createdAt - a.createdAt);
    // A cover is opened before the trader signs. One whose buy was never signed still gets resolved by the
    // keeper, so only covers with a buy on record, or cover tokens in the wallet, belong to the trader.
    const withStatus = await Promise.all(mine.map(marketStatus));
    return withStatus.filter((c) => c.buyTx || (c.traderYes ?? 0) > 0);
  },

  // Unsigned claim transaction for a resolved market.
  "POST /claim": async (_url, req) => {
    const { market, trader } = await readJson(req);
    return { transaction: await buildClaimTx(connection, client, new PublicKey(market), new PublicKey(trader)) };
  },

  // Devnet only: test mUSDC from the pm-AMM faucet and a little devnet SOL for fees.
  "POST /faucet": async (_url, req) => {
    const { wallet } = await readJson(req);
    const to = new PublicKey(wallet);
    const faucet = await fetch(MUSDC_FAUCET, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: to.toBase58() }),
    });
    let solTx: string | null = null;
    if ((await connection.getBalance(to)) < 0.05 * LAMPORTS_PER_SOL) {
      const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: house.publicKey, toPubkey: to, lamports: 0.1 * LAMPORTS_PER_SOL }));
      solTx = explorerTx(await sendAndConfirmTransaction(connection, tx, [house]));
    }
    return { musdcFaucet: faucet.status, solTx };
  },
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "OPTIONS") return send(res, 204, null);
  const handler = routes[`${req.method} ${url.pathname}`];
  if (!handler) return send(res, 404, { error: "not found" });
  try {
    send(res, 200, await handler(url, req));
  } catch (e) {
    const err = e as Error & { status?: number };
    console.error(`${req.method} ${url.pathname}:`, err.message);
    send(res, err.status ?? 500, { error: err.message });
  }
}).listen(PORT, () => {
  console.log(`Mecha API on http://localhost:${PORT} (house ${house.publicKey.toBase58()})`);
  startKeeper(client, house, store);
});
