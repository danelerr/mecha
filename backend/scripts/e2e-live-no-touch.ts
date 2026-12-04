// End-to-end test of the case that does not pay, against the running API, with a devnet keypair standing in
// for the phone wallet: buy a live cover whose level sits far under the current SOL mark (Phoenix), let the
// window run out without a touch, and record the keeper's NO resolution. The trader keeps nothing; the house
// keeps the premium.
import { Connection, Transaction, sendAndConfirmRawTransaction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { DEVNET_RPC, MUSDC, explorerTx, loadKeypair } from "../src/config.js";

const API = process.env.MECHA_API ?? "http://localhost:8787";
const DISTANCE = Number(process.env.DISTANCE ?? 0.15);
const DURATION_SECS = Number(process.env.DURATION_SECS ?? 3600);
const trader = loadKeypair("MECHA_TRADER_KEYPAIR");
const connection = new Connection(DEVNET_RPC, "confirmed");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const musdc = async () =>
  Number((await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(MUSDC, trader.publicKey))).value.uiAmount);
const call = async (path: string, body?: unknown) => {
  const res = await fetch(API + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  const json = await res.json();
  if (!res.ok) throw new Error(`${path}: ${JSON.stringify(json)}`);
  return json as any;
};
async function signAndSend(b64: string) {
  const tx = Transaction.from(Buffer.from(b64, "base64"));
  tx.partialSign(trader);
  return sendAndConfirmRawTransaction(connection, tx.serialize(), { commitment: "confirmed" });
}

const before = await musdc();
// MARKET resumes watching a cover bought earlier instead of buying a new one.
let market = process.env.MARKET;
if (!market) {
  const opened = await call("/cover", {
    trader: trader.publicKey.toBase58(),
    distance: DISTANCE,
    hours: Math.max(1, Math.round(DURATION_SECS / 3600)),
    durationSecs: DURATION_SECS,
    payout: 20,
    mode: "live",
  });
  console.log("cover", opened.cover.market, "start", opened.cover.startPrice, "level", opened.cover.level, "premium", opened.cover.premium);
  const buySig = await signAndSend(opened.transaction);
  await call("/cover/bought", { market: opened.cover.market, signature: buySig });
  console.log("bought", explorerTx(buySig));
  market = opened.cover.market as string;
}

let status: any;
for (;;) {
  try {
    status = await call(`/cover?market=${market}`);
  } catch (e) {
    console.log("status read failed, retrying:", String((e as Error).message).slice(0, 80));
    await sleep(5_000);
    continue;
  }
  const lowest = status.lowest?.price;
  process.stdout.write(`\rlowest ${lowest ?? "-"} touch ${status.touch ? "YES" : "no"} frozen ${status.frozen?.reason ?? "-"} resolved ${status.resolved?.side ?? "-"}   `);
  if (status.resolved) break;
  await sleep(30_000);
}
console.log("\ntouch:", status.touch ?? null, "\nlowest:", status.lowest, "\nresolved:", status.resolved);
console.log("net mUSDC for the trader", +((await musdc()) - before).toFixed(6));
