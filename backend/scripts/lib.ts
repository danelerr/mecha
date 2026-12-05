// Shared by the end-to-end scripts: a devnet keypair stands in for the phone wallet, against the running API.
import { Connection, Transaction, sendAndConfirmRawTransaction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { DEVNET_RPC, MUSDC, loadKeypair } from "../src/config.js";

const API = process.env.MECHA_API ?? "http://localhost:8787";
export const trader = loadKeypair("MECHA_TRADER_KEYPAIR");
const connection = new Connection(DEVNET_RPC, "confirmed");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const musdc = async () =>
  Number((await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(MUSDC, trader.publicKey))).value.uiAmount);

export async function call(path: string, body?: unknown) {
  const res = await fetch(API + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  const json = await res.json();
  if (!res.ok) throw new Error(`${path}: ${JSON.stringify(json)}`);
  return json as any;
}

export async function signAndSend(b64: string) {
  const tx = Transaction.from(Buffer.from(b64, "base64"));
  tx.partialSign(trader);
  return sendAndConfirmRawTransaction(connection, tx.serialize(), { commitment: "confirmed" });
}

// Polls the cover until the keeper resolves it, printing what the keeper has seen so far.
export async function waitForResolution(market: string, everyMs: number) {
  for (;;) {
    let status: any;
    try {
      status = await call(`/cover?market=${market}`);
    } catch (e) {
      console.log("status read failed, retrying:", String((e as Error).message).slice(0, 80));
      await sleep(5_000);
      continue;
    }
    process.stdout.write(
      `\rlowest ${status.lowest?.price ?? "-"} touch ${status.touch ? "YES" : "no"} frozen ${status.frozen?.reason ?? "-"} resolved ${status.resolved?.side ?? "-"}   `,
    );
    if (status.resolved) return status;
    await sleep(everyMs);
  }
}
