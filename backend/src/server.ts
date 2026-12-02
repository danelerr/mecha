// Mecha API for the Android app (devnet). The house keypair creates and funds cover markets; the
// trader's wallet only ever signs the buy transaction this server returns, on the phone.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { devnetClient, explorerTx, loadKeypair, MUSDC_FAUCET } from "./config.js";
import { type Candle, fetchHourlyCandles } from "./history.js";
import { estimatePrice } from "./pricing.js";
import { MIN_SEED_PRICE, quoteCover, seededPool } from "./amm.js";
import { liveQuote, pushDownTo } from "./market.js";
import { markPrice, traderAccount } from "./phoenix.js";
import { buildBuyCoverTx } from "./tx.js";

const PORT = Number(process.env.MECHA_PORT ?? 8787);
const POOL_MULTIPLE = 10;
const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const { connection, client } = devnetClient(house);

let candles: Candle[] = [];
let candlesAt = 0;
async function solCandles(): Promise<Candle[]> {
  if (Date.now() - candlesAt > 3_600_000) {
    candles = await fetchHourlyCandles("SOLUSDT", 365);
    candlesAt = Date.now();
  }
  return candles;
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

type Handler = (url: URL, req: IncomingMessage) => Promise<unknown>;

const routes: Record<string, Handler> = {
  "GET /health": async () => ({ ok: true, house: house.publicKey.toBase58() }),

  // Phoenix account by wallet, read-only.
  "GET /phoenix": async (url) => traderAccount(required(url, "authority")),

  // Price of a cover: distance below the current mark, window in hours, payout in USDC.
  "GET /quote": async (url) => {
    const distance = Number(required(url, "distance"));
    const hours = Number(url.searchParams.get("hours") ?? 8);
    const payout = Number(url.searchParams.get("payout") ?? 100);
    const price = estimatePrice(await solCandles(), { distance, hours });
    const q = quoteCover(seededPool(payout * POOL_MULTIPLE, price.quotedProbability), payout, price.quotedProbability);
    return { mark: await markPrice("SOL"), ...price, payout, premium: q.premium, effectivePrice: q.effectivePrice };
  },

  // Opens a cover market for the trader and returns the unsigned buy transaction to sign.
  "POST /cover": async (_url, req) => {
    const { trader, distance, hours = 8, payout = 20, durationSecs } = await readJson(req);
    const traderKey = new PublicKey(trader);
    const mark = await markPrice("SOL");
    const level = +(mark * (1 - Number(distance))).toFixed(2);
    const price = estimatePrice(await solCandles(), { distance: Number(distance), hours });
    const created = await client.send.createMarket({
      name: `SOL<=${level} ${hours}h`,
      durationSecs: durationSecs ?? hours * 3600,
      initialPriceBps: Math.round(Math.max(price.quotedProbability, MIN_SEED_PRICE) * 10_000),
      depositUsdc: payout * POOL_MULTIPLE,
    });
    const market = new PublicKey(created.marketPda);
    const push = await pushDownTo(client, market, price.quotedProbability);
    const q = await liveQuote(client, market, payout);
    const premiumMicro = Math.ceil(q.premium * 1e6);
    const tx = await buildBuyCoverTx(connection, client, market, traderKey, premiumMicro, Math.floor(payout * 0.99 * 1e6));
    return {
      market: created.marketPda,
      level,
      mark,
      hours,
      payout,
      premium: premiumMicro / 1e6,
      quotedProbability: price.quotedProbability,
      fairProbability: price.fairProbability,
      createTx: explorerTx(created.signature),
      pushDownTx: push && explorerTx(push.sig),
      transaction: tx,
    };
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

function required(url: URL, key: string): string {
  const v = url.searchParams.get(key);
  if (!v) throw Object.assign(new Error(`missing ${key}`), { status: 400 });
  return v;
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "OPTIONS") return send(res, 204, null);
  const handler = routes[`${req.method} ${url.pathname}`];
  if (!handler) return send(res, 404, { error: "not found" });
  try {
    send(res, 200, await handler(url, req));
  } catch (e) {
    const err = e as Error & { status?: number };
    send(res, err.status ?? 500, { error: err.message });
  }
}).listen(PORT, () => console.log(`Mecha API on http://localhost:${PORT} (house ${house.publicKey.toBase58()})`));
