// Claims a resolved cover for the devnet test trader, through the API: MARKET=<market> tsx scripts/claim-cover.ts
import { Connection, Transaction, sendAndConfirmRawTransaction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { DEVNET_RPC, MUSDC, explorerTx, loadKeypair } from "../src/config.js";

const API = process.env.MECHA_API ?? "http://localhost:8787";
const market = process.env.MARKET!;
const trader = loadKeypair("MECHA_TRADER_KEYPAIR");
const connection = new Connection(DEVNET_RPC, "confirmed");
const musdc = async () =>
  Number((await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(MUSDC, trader.publicKey))).value.uiAmount);

const status = await (await fetch(`${API}/cover?market=${market}`)).json();
console.log("touch", status.touch?.price, status.touch?.source, "\nresolved", status.resolved);
const before = await musdc();
const res = await fetch(`${API}/claim`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ market, trader: trader.publicKey.toBase58() }),
});
const { transaction } = (await res.json()) as { transaction: string };
const tx = Transaction.from(Buffer.from(transaction, "base64"));
tx.partialSign(trader);
const sig = await sendAndConfirmRawTransaction(connection, tx.serialize(), { commitment: "confirmed" });
console.log("claimed", explorerTx(sig), "mUSDC received", +((await musdc()) - before).toFixed(6));
