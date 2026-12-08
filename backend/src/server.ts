// Mecha API for the Android app (devnet). The house keypair creates and funds cover markets and runs the
// keeper; the trader's wallet only signs the buy and claim transactions this server returns, on the phone.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { devnetClient, explorerTx, loadKeypair, MUSDC, MUSDC_FAUCET, PUBLIC_DEVNET_RPC } from "./config.js";
import { type Candle, fetchHourlyCandles } from "./history.js";
import { estimatePrice } from "./pricing.js";
import { MIN_SEED_PRICE, quoteCover, seededPool } from "./amm.js";
import { liveQuote, pushDownTo } from "./market.js";
import { markPrice, traderAccount } from "./phoenix.js";
import { buildBuyCoverTx, buildClaimTx } from "./tx.js";
import { CoverStore, type CoverRecord } from "./covers.js";
import { publishMemo, replayPlayMs, startKeeper } from "./keeper.js";
import { coverMemo, recoverCovers } from "./recover.js";
import { createCoverMarket } from "./program.js";

// New covers go through Mecha's cover program unless MECHA_USE_PROGRAM=0.
const USE_PROGRAM = process.env.MECHA_USE_PROGRAM !== "0";
import { loadReplay, type ReplayPath } from "./replay.js";
import { auditHouse, type HouseAudit } from "./audit.js";

const PORT = Number(process.env.PORT ?? process.env.MECHA_PORT ?? 8787); // PORT: set by hosts such as Render
const POOL_MULTIPLE = 10;
const REPLAY = "sol-2026-12-03";
const REPLAY_DURATION_SECS = 420;
// Time allowed to approve the buy in the wallet: the premium is quoted on the pool as it will be then.
const SIGNING_SECS = 60;
// A cover's market is opened and funded by the house before the trader signs. These caps keep anyone from
// locking the house's mUSDC in markets nobody buys: covers still waiting for a signature, per wallet and in
// total, over the last few minutes.
const MAX_PAYOUT = 50;
const UNSIGNED_WINDOW_MS = 10 * 60_000;
const UNSIGNED_PER_WALLET = 3;
const UNSIGNED_TOTAL = 10;
// The judges' page (/try) runs a replay cover with no wallet: the server's own test keypair buys it and the
// keeper claims it. One run plays at a time (a second visitor watches the same one), with a daily cap.
const SANDBOX_REPLAY_SECS = 330; // pm-AMM markets last over 300 s
// Each market costs the house about 0.05 devnet SOL it does not get back, and devnet airdrops are rate-limited.
const SANDBOX_RUNS_PER_DAY = 15;
const HOUSE_MIN_SOL = 0.3;
const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const sandboxTrader = process.env.MECHA_SANDBOX_KEYPAIR ? loadKeypair("MECHA_SANDBOX_KEYPAIR") : null;
const { connection, client } = devnetClient(house);
// The audit reads every market the house created with getProgramAccounts, which a dedicated RPC's free tier may
// not serve, so it uses the public RPC; it runs at most every five minutes.
const audits = devnetClient(house, PUBLIC_DEVNET_RPC);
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

// The public devnet RPC rate-limits (HTTP 429), and the app asks for every cover every few seconds. A market's YES
// mint never changes, and a claimed cover stays claimed, so those are read once; the rest is reused for a few
// seconds.
const yesMints = new Map<string, PublicKey>();
const yesHeld = new Map<string, { at: number; amount: number }>();
// fresh: skip the cache, for the app checking whether its own transaction landed.
async function marketStatus(cover: CoverRecord, fresh = false) {
  let yesMint = yesMints.get(cover.market);
  if (!yesMint) {
    const m = await withRetry(() => client.fetchMarket(new PublicKey(cover.market)));
    if (m) yesMints.set(cover.market, (yesMint = m.yesMint));
  }
  // What the trader holds now: YES tokens before a claim, none after.
  const cached = yesHeld.get(cover.market);
  const ttl = fresh ? 0 : cover.resolved ? (cached?.amount === 0 ? Infinity : 8_000) : 4_000;
  let traderYes = cached && Date.now() - cached.at < ttl ? cached.amount : undefined;
  if (traderYes === undefined) {
    traderYes = yesMint ? await tokenBalance(new PublicKey(cover.trader), yesMint) : 0;
    yesHeld.set(cover.market, { at: Date.now(), amount: traderYes });
  }
  // When the replay's last recorded minute plays, so the app's replay clock matches the keeper's.
  const playEndsAt = cover.mode === "replay" ? cover.createdAt + replayPlayMs(cover) : undefined;
  return { ...cover, traderYes, playEndsAt };
}

// Opens a cover market for a trader and returns the unsigned buy transaction for the trader to sign.
// mode "replay" plays a recorded wick over a few minutes instead of watching the live Phoenix mark.
interface CoverRequest {
  trader: PublicKey;
  hours: number;
  payout: number;
  mode: "live" | "replay";
  level?: number;
  distance?: number;
  durationSecs?: number;
  sandbox?: boolean;
}

async function openCover(r: CoverRequest) {
  const { trader, hours, payout, mode } = r;
  if ((await tokenBalance(house.publicKey, MUSDC)) < payout * POOL_MULTIPLE) {
    throw Object.assign(new Error("the devnet house is out of test mUSDC"), { status: 503 });
  }
  const replay = mode === "replay" ? loadReplay(REPLAY) : null;
  const startPrice = replay ? replay.open : await markPrice("SOL");
  // A live cover takes the position's own liquidation price when the app sends it, so the level covered is
  // the one the app showed even if the mark has moved since.
  const level = !replay && r.level ? Number(r.level) : +(startPrice * (1 - Number(r.distance))).toFixed(4);
  const distance = (startPrice - level) / startPrice;
  if (!(distance > 0 && distance < 0.5)) throw Object.assign(new Error("level must be 0–50% under the price"), { status: 400 });
  const price = estimatePrice(await pricingCandles(replay), { distance, hours });
  const durationSecs =
    mode === "replay" ? (r.sandbox ? SANDBOX_REPLAY_SECS : REPLAY_DURATION_SECS) : Math.round(Number(r.durationSecs ?? hours * 3600));

  const params = {
    name: `SOL<=${level.toFixed(2)} ${mode === "replay" ? "replay" : `${hours}h`}`,
    durationSecs,
    initialPriceBps: Math.round(Math.max(price.quotedProbability, MIN_SEED_PRICE) * 10_000),
    depositUsdc: payout * POOL_MULTIPLE,
  };
  const created = USE_PROGRAM ? await createCoverMarket(connection, client, house, params) : await client.send.createMarket(params);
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
    sandbox: r.sandbox || undefined,
    program: USE_PROGRAM || undefined,
  };
  store.put(cover);
  // The terms go on chain too, so a restart without a disk can read the cover back (recover.ts).
  publishMemo(connection, house, coverMemo(cover)).catch((e) => console.error(`cover memo of ${cover.market}:`, String((e as Error).message).slice(0, 120)));
  return {
    cover,
    fairProbability: price.fairProbability,
    createTx: explorerTx(created.signature),
    pushDownTx: push && explorerTx(push.sig),
    transaction: tx,
  };
}

// Test mUSDC for a wallet. The pm-AMM faucet comes first; it has a daily cap shared by everyone who uses it, so when
// it refuses, the house sends HOUSE_FAUCET_MUSDC of its own, up to HOUSE_FAUCET_DAILY wallets a day.
const HOUSE_FAUCET_MUSDC = 5;
const HOUSE_FAUCET_DAILY = 100;
const houseFaucetDays = new Map<string, number>();
async function sendTestMusdc(to: PublicKey): Promise<string | null> {
  const faucet = await fetch(MUSDC_FAUCET, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: to.toBase58() }),
  }).catch(() => null);
  if (faucet?.ok) return null;
  const held = await tokenBalance(to, MUSDC);
  if (held >= HOUSE_FAUCET_MUSDC) {
    // The app shows this sentence as it is (it contains "faucet"), so it says what happened.
    throw Object.assign(new Error(`you already have ${held.toFixed(2)} test mUSDC, enough to buy cover; the faucet only tops up wallets with less than ${HOUSE_FAUCET_MUSDC}`), { status: 400 });
  }
  const day = new Date().toISOString().slice(0, 10);
  const given = houseFaucetDays.get(day) ?? 0;
  if (given >= HOUSE_FAUCET_DAILY) {
    throw Object.assign(new Error(`the test token faucet answered ${faucet?.status ?? "nothing"}, try again later`), { status: 502 });
  }
  houseFaucetDays.set(day, given + 1);
  const dest = getAssociatedTokenAddressSync(MUSDC, to);
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(house.publicKey, dest, to, MUSDC),
    createTransferCheckedInstruction(getAssociatedTokenAddressSync(MUSDC, house.publicKey), MUSDC, dest, house.publicKey, HOUSE_FAUCET_MUSDC * 1e6, 6),
  );
  return explorerTx(await sendAndConfirmTransaction(connection, tx, [house]));
}

// Tops up the sandbox wallet: test mUSDC and a little devnet SOL from the house.
async function fundSandbox(wallet: PublicKey) {
  if ((await tokenBalance(wallet, MUSDC)) < 2) await sendTestMusdc(wallet);
  if ((await connection.getBalance(wallet)) < 0.05 * LAMPORTS_PER_SOL) {
    const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: house.publicKey, toPubkey: wallet, lamports: 0.1 * LAMPORTS_PER_SOL }));
    await sendAndConfirmTransaction(connection, tx, [house]);
  }
}

const sandboxCovers = () => store.all().filter((c) => c.sandbox).sort((a, b) => b.createdAt - a.createdAt);
// A run is still playing until its payout is claimed (or it resolved without one), for at most 15 minutes.
const playing = (c: CoverRecord) => !c.claimTx && c.resolved?.side !== "no" && Date.now() - c.createdAt < 15 * 60_000;

let audit: { at: number; result: HouseAudit } | null = null;
let starting: Promise<string> | null = null;
async function startSandboxRun(trader: typeof house): Promise<string> {
  if ((await connection.getBalance(house.publicKey)) < HOUSE_MIN_SOL * LAMPORTS_PER_SOL) {
    // Try a devnet airdrop before giving up; the faucet often refuses.
    await connection.requestAirdrop(house.publicKey, LAMPORTS_PER_SOL).catch(() => undefined);
    throw Object.assign(new Error("the devnet house is low on SOL; the finished run below has every link"), { status: 503 });
  }
  await fundSandbox(trader.publicKey);
  const opened = await openCover({ trader: trader.publicKey, hours: 8, payout: 20, mode: "replay", distance: 0.077, sandbox: true });
  const tx = Transaction.from(Buffer.from(opened.transaction, "base64"));
  tx.partialSign(trader);
  const sig = await connection.sendRawTransaction(tx.serialize());
  await connection.confirmTransaction(sig, "confirmed");
  opened.cover.buyTx = explorerTx(sig);
  store.put(opened.cover);
  return opened.cover.market;
}

// The latest run of the attack script (scripts/try-to-cheat.ts), for the judges' page.
function latestAttacks(): unknown {
  if (!existsSync("results")) return null;
  const files = readdirSync("results").filter((f) => /^attacks-.*\.json$/.test(f)).sort();
  return files.length ? JSON.parse(readFileSync(`results/${files[files.length - 1]}`, "utf8")) : null;
}

type Handler = (url: URL, req: IncomingMessage) => Promise<unknown>;

const routes: Record<string, Handler> = {
  // ?rpc=1 also checks the devnet RPC, for the GitHub check that keeps the judges' page awake and alerts when it breaks.
  "GET /health": async (url) => {
    const slot = url.searchParams.get("rpc") ? await connection.getSlot() : undefined;
    return { ok: true, house: house.publicKey.toBase58(), covers: store.all().length, slot };
  },

  // Phoenix account by wallet, read-only, plus the current SOL mark.
  "GET /phoenix": async (url) => ({ mark: await markPrice("SOL"), ...(await traderAccount(required(url, "authority"))) }),

  // Price of a cover: distance below the current mark, window in hours, payout in mUSDC.
  "GET /quote": async (url) => {
    const distance = Number(required(url, "distance"));
    const hours = Number(url.searchParams.get("hours") ?? 8);
    const payout = Number(url.searchParams.get("payout") ?? 20);
    const replay = url.searchParams.get("mode") === "replay" ? loadReplay(REPLAY) : null;
    const price = estimatePrice(await pricingCandles(replay), { distance, hours });
    const q = quoteCover(seededPool(payout * POOL_MULTIPLE, price.quotedProbability), payout, price.quotedProbability);
    return { ...price, hours, payout, premium: q.premium, effectivePrice: q.effectivePrice };
  },

  // Candles for the app's chart. replay: the recorded wick in 10-minute candles; live: the last 24 hourly candles.
  "GET /chart": async (url) => {
    if (url.searchParams.get("mode") === "replay") {
      const p = loadReplay(REPLAY);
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

  // Opens a cover market for the trader and returns the unsigned buy transaction to sign.
  // mode "replay" plays a recorded wick over ~7 minutes instead of watching the live Phoenix mark.
  "POST /cover": async (_url, req) => {
    const body = await readJson(req);
    const trader = new PublicKey(body.trader);
    const hours = Number(body.hours ?? 8);
    const payout = Number(body.payout ?? 20);
    const mode: "live" | "replay" = body.mode === "replay" ? "replay" : "live";
    if (!(payout > 0 && payout <= MAX_PAYOUT)) {
      throw Object.assign(new Error(`payout must be between 0 and ${MAX_PAYOUT} mUSDC`), { status: 400 });
    }
    const recentUnsigned = store.all().filter((c) => !c.buyTx && Date.now() - c.createdAt < UNSIGNED_WINDOW_MS);
    if (recentUnsigned.length >= UNSIGNED_TOTAL) {
      throw Object.assign(new Error("too many covers are waiting for a signature, try again in a few minutes"), { status: 429 });
    }
    if (recentUnsigned.filter((c) => c.trader === trader.toBase58()).length >= UNSIGNED_PER_WALLET) {
      throw Object.assign(new Error("this wallet has covers waiting for a signature, approve one or try again in a few minutes"), { status: 429 });
    }
    return openCover({ trader, hours, payout, mode, level: body.level, distance: body.distance, durationSecs: body.durationSecs });
  },

  // The app reports the buy it signed. Without a signature (the wallet sent the buy but closed before answering),
  // the buy is the latest transaction on the trader's account for this market's cover tokens.
  "POST /cover/bought": async (_url, req) => {
    const { market, signature } = await readJson(req);
    const cover = store.get(String(market));
    if (!cover) throw Object.assign(new Error("unknown market"), { status: 404 });
    let sig = signature ? String(signature) : undefined;
    if (!sig) {
      const m = await client.fetchMarket(new PublicKey(cover.market));
      const yes = m && getAssociatedTokenAddressSync(m.yesMint, new PublicKey(cover.trader));
      sig = yes ? (await connection.getSignaturesForAddress(yes, { limit: 1 }))[0]?.signature : undefined;
    }
    if (sig) cover.buyTx = explorerTx(sig);
    store.put(cover);
    return cover;
  },

  "GET /cover": async (url) => {
    const cover = store.get(required(url, "market"));
    if (!cover) throw Object.assign(new Error("unknown market"), { status: 404 });
    return marketStatus(cover, true);
  },

  "GET /covers": async (url) => {
    const trader = required(url, "trader");
    const mine = store.all().filter((c) => c.trader === trader).sort((a, b) => b.createdAt - a.createdAt);
    // A cover is opened before the trader signs. One whose buy was never signed still gets resolved by the
    // keeper, so only covers with a buy on record, or cover tokens in the wallet, belong to the trader.
    const withStatus = await Promise.all(mine.map((c) => marketStatus(c)));
    return withStatus.filter((c) => c.buyTx || (c.traderYes ?? 0) > 0);
  },

  // Unsigned claim transaction for a resolved market.
  "POST /claim": async (_url, req) => {
    const { market, trader } = await readJson(req);
    return { transaction: await buildClaimTx(connection, client, new PublicKey(market), new PublicKey(trader)) };
  },

  // The judges' page: starts a replay cover bought by the server's test wallet, or joins the one playing.
  "POST /sandbox": async () => {
    if (!sandboxTrader) throw Object.assign(new Error("the judges' sandbox is not set up on this server"), { status: 503 });
    const current = sandboxCovers()[0];
    if (current && playing(current)) return { market: current.market, joined: true };
    if (starting) return { market: await starting, joined: true };
    if (sandboxCovers().filter((c) => Date.now() - c.createdAt < 24 * 3_600_000).length >= SANDBOX_RUNS_PER_DAY) {
      throw Object.assign(new Error("the sandbox has run its daily number of times; the finished run below has every link"), { status: 429 });
    }
    starting = startSandboxRun(sandboxTrader).finally(() => (starting = null));
    return { market: await starting, joined: false };
  },

  // The latest sandbox run, playing or finished, so the page can show it on arrival.
  "GET /sandbox/latest": async () => {
    const c = sandboxCovers()[0];
    return c ? { ...(await marketStatus(c)), claimTx: c.claimTx, playing: playing(c) } : null;
  },

  "GET /attacks": async () => latestAttacks(),

  // The audit of the house from chain data (src/audit.ts), at most every five minutes.
  "GET /audit": async () => {
    if (!audit || Date.now() - audit.at > 5 * 60_000) audit = { at: Date.now(), result: await auditHouse(audits.client, audits.connection, house.publicKey) };
    return audit.result;
  },

  // Devnet only: test mUSDC (from the pm-AMM faucet, or from the house when it refuses) and a little devnet SOL for fees.
  "POST /faucet": async (_url, req) => {
    const { wallet } = await readJson(req);
    const to = new PublicKey(wallet);
    const musdcTx = await sendTestMusdc(to);
    let solTx: string | null = null;
    if ((await connection.getBalance(to)) < 0.05 * LAMPORTS_PER_SOL) {
      const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: house.publicKey, toPubkey: to, lamports: 0.1 * LAMPORTS_PER_SOL }));
      solTx = explorerTx(await sendAndConfirmTransaction(connection, tx, [house]));
    }
    return { solTx, musdcTx };
  },
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "OPTIONS") return send(res, 204, null);
  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/try")) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
    return res.end(readFileSync("web/try.html"));
  }
  const handler = routes[`${req.method} ${url.pathname}`];
  if (!handler) return send(res, 404, { error: "not found" });
  try {
    send(res, 200, await handler(url, req));
  } catch (e) {
    const err = e as Error & { status?: number };
    console.error(`${req.method} ${url.pathname}:`, err.message);
    // A rate limit from the devnet RPC reaches the app as a short, plain message instead of a raw RPC error.
    if (/429|Too Many Requests|rate limit/i.test(err.message)) {
      return send(res, 503, { error: "the devnet network is busy right now, try again in a minute" });
    }
    send(res, err.status ?? 500, { error: err.message });
  }
}).listen(PORT, () => {
  console.log(`Mecha API on http://localhost:${PORT} (house ${house.publicKey.toBase58()})`);
  // Covers from the last day that the local file lost (a restart on Render) come back from the house's memos
  // before the keeper starts.
  recoverCovers(connection, house.publicKey, store, Date.now() - 24 * 3_600_000)
    .then((n) => n && console.log(`recovered ${n} covers from their memos on chain`))
    .catch((e) => console.error("recovering covers:", String((e as Error).message).slice(0, 120)))
    .finally(() => startKeeper(client, connection, house, store, { sandboxTrader }));
  // Render's free plan stops a service after 15 minutes without inbound requests, and GitHub runs scheduled checks
  // hours late. On Render (which sets RENDER_EXTERNAL_URL) the service requests its own public URL every ten
  // minutes, so a judge never waits for it to wake up.
  const self = process.env.RENDER_EXTERNAL_URL;
  if (self) {
    setInterval(() => fetch(`${self}/health`).catch(() => undefined), 10 * 60_000);
    console.log(`keeping ${self} awake`);
  }
});
