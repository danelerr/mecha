// Tries to cheat Mecha's cover program on devnet, with the client-side check off so the programs answer on
// chain. Market A gets a touch, market B doesn't. Writes results/program-attacks-<date>.json.
//   npx tsx scripts/try-to-cheat-program.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { PublicKey, Transaction, type Keypair, type TransactionInstruction } from "@solana/web3.js";
import { devnetClient, explorerTx, loadKeypair } from "../src/config.js";
import { createCoverMarket, reportTouch, resolveIx } from "../src/program.js";

const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const outsider = loadKeypair("MECHA_SANDBOX_KEYPAIR"); // any wallet that is not the house
const { client, connection } = devnetClient(house);
const results: { attempt: string; expected: string; outcome: string; tx: string }[] = [];

async function sendRaw(ixs: TransactionInstruction[], signers: Keypair[]) {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = signers[0]!.publicKey;
  tx.recentBlockhash = (await connection.getLatestBlockhash("confirmed")).blockhash;
  tx.sign(...signers);
  const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: true });
  await connection.confirmTransaction(sig, "confirmed").catch(() => undefined); // a failed transaction is the point here
  let got = null;
  for (let i = 0; i < 20 && !got; i++) {
    got = await connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!got) await new Promise((r) => setTimeout(r, 1500));
  }
  const logs = got?.meta?.logMessages ?? [];
  const err = got?.meta?.err ? (logs.find((l) => /Error Code|custom program error|failed/.test(l)) ?? JSON.stringify(got.meta.err)) : "succeeded";
  return { sig, err };
}
async function attempt(what: string, expected: string, ixs: () => Promise<TransactionInstruction[]>, signers: Keypair[]) {
  const { sig, err } = await sendRaw(await ixs(), signers);
  results.push({ attempt: what, expected, outcome: err, tx: explorerTx(sig) });
  console.log(`${what}\n  ${err}\n  ${explorerTx(sig)}`);
}

const opts = { durationSecs: 320, initialPriceBps: 100, depositUsdc: 5 };
// MARKET_A and MARKET_B resume a run whose markets are already open (A with its touch recorded).
const a = process.env.MARKET_A ? new PublicKey(process.env.MARKET_A) : new PublicKey((await createCoverMarket(connection, client, house, { ...opts, name: "SOL<=62.52 cheat test A" })).marketPda);
const b = process.env.MARKET_B ? new PublicKey(process.env.MARKET_B) : new PublicKey((await createCoverMarket(connection, client, house, { ...opts, name: "SOL<=62.52 cheat test B" })).marketPda);
console.log("A", a.toBase58(), "B", b.toBase58());
if (!process.env.MARKET_A) console.log("touch on A", await reportTouch(connection, house, a, 62.35, Date.now()));

const touchIx = async (market: PublicKey, price: number) => {
  const { TransactionInstruction: Ix } = await import("@solana/web3.js");
  const { coverPda, MECHA_PROGRAM } = await import("../src/program.js");
  const data = Buffer.alloc(17);
  data[0] = 1;
  data.writeBigUInt64LE(BigInt(Math.round(price * 1e6)), 1);
  data.writeBigInt64LE(BigInt(Math.floor(Date.now() / 1000)), 9);
  return [new Ix({ programId: MECHA_PROGRAM, keys: [{ pubkey: house.publicKey, isSigner: true, isWritable: false }, { pubkey: coverPda(market), isSigner: false, isWritable: true }], data })];
};
const pmResolve = async (market: PublicKey, side: "yes" | "no") => [await (client.ix as any).resolveMarket({ signer: house.publicKey, market, side })];

await attempt("The keeper changes the touch it recorded on A", "refused: AlreadyTouched", () => touchIx(a, 70), [house]);
await attempt("Anyone resolves A before it ends", "refused: NotEnded", async () => [resolveIx(a)], [outsider]);

const end = Number((await client.fetchMarket(a))!.endTs);
const wait = (end + 3) * 1000 - Date.now();
console.log(`waiting ${Math.round(wait / 1000)} s for the end`);
await new Promise((r) => setTimeout(r, Math.max(0, wait)));

await attempt("The house resolves A NO directly in pm-AMM, after a recorded touch", "refused: Unauthorized", () => pmResolve(a, "no"), [house]);
await attempt("The keeper records a touch on B after it ended", "refused: Ended", () => touchIx(b, 62.35), [house]);
await attempt("A wallet that is not the house resolves A through the program", "YES", async () => [resolveIx(a)], [outsider]);
await attempt("A wallet that is not the house resolves B through the program", "NO", async () => [resolveIx(b)], [outsider]);
for (const m of [a, b]) {
  const after = await client.fetchMarket(m);
  console.log(m.toBase58(), "winning side", after!.winningSide === 1 ? "YES" : after!.winningSide === 2 ? "NO" : after!.winningSide);
}

mkdirSync("results", { recursive: true });
const file = `results/program-attacks-${new Date().toISOString().slice(0, 10)}.json`;
writeFileSync(file, JSON.stringify({ program: "EAdJK7DYWgqE4XTuGCWU7p926Buz6UE9BXf2AyqTs6yg", marketA: a.toBase58(), marketB: b.toBase58(), results }, null, 2));
console.log("wrote", file);
