// Diagnoses a buy that fails with SlippageExceeded: opens a replay cover through the API, then compares the
// YES the model expects for the quoted premium with what the swap would give, simulated on devnet, now and a
// few seconds later.
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { DEVNET_RPC, devnetClient, loadKeypair } from "../src/config.js";
import { yesForUsdc } from "../src/amm.js";
import { poolPrice, poolStateAt } from "../src/market.js";
import { buildBuyCoverTx } from "../src/tx.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";

const API = process.env.MECHA_API ?? "http://localhost:8787";
const trader = loadKeypair("MECHA_TRADER_KEYPAIR");
const connection = new Connection(DEVNET_RPC, "confirmed");
const { client } = devnetClient(loadKeypair("MECHA_HOUSE_KEYPAIR"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const res = await fetch(API + "/cover", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ trader: trader.publicKey.toBase58(), distance: 0.077, hours: 8, payout: 20, mode: "replay" }),
});
const opened = (await res.json()) as any;
if (!res.ok) throw new Error(JSON.stringify(opened));
const market = new PublicKey(opened.cover.market);
console.log("premium", opened.cover.premium, "quoted p", opened.cover.quotedProbability);

for (const wait of [0, 5000, 15000]) {
  await sleep(wait);
  const m = (await client.fetchMarket(market))!;
  const now = Date.now() / 1000;
  const pool = poolStateAt(m, now);
  const expected = yesForUsdc(pool, opened.cover.premium);
  // The same buy with a minimum of 1 micro-YES, to read what the swap really gives.
  const b64 = await buildBuyCoverTx(connection, client, market, trader.publicKey, Math.ceil(opened.cover.premium * 1e6), 1);
  const tx = Transaction.from(Buffer.from(b64, "base64"));
  tx.partialSign(trader);
  const yesAta = getAssociatedTokenAddressSync(m.yesMint, trader.publicKey);
  const sim = await connection.simulateTransaction(tx, undefined, [yesAta]);
  const data = sim.value.accounts?.[0]?.data?.[0];
  const got = data ? Number(Buffer.from(data, "base64").readBigUInt64LE(64)) / 1e6 : NaN;
  console.log(
    `t+${wait / 1000}s remaining ${(Number(m.endTs.toString()) - now).toFixed(0)}s price ${poolPrice(pool).toFixed(4)} model YES ${expected.toFixed(4)} chain YES ${got.toFixed(4)} err ${sim.value.err ? JSON.stringify(sim.value.err) : "none"}`,
  );
}
