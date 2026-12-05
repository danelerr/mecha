// Four ways to cheat a cover market, each sent to devnet with the preflight check off so the program itself
// rejects it on chain and the failed transaction stays in the explorer:
//   1. the house resolves the market before the window ends (pm-AMM: only after end_ts, even for the creator)
//   2. a wallet that is not the creator resolves it (only the creator can)
//   3. a trader buys cover once the house has stopped selling (no liquidity left to buy from)
//   4. a trader claims a payout on a cover that lost
// Writes results/attacks-<date>.json for the README and the judges' page. Devnet keypairs only.
import { mkdirSync, writeFileSync } from "node:fs";
import { ComputeBudgetProgram, Keypair, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstructionWithDerivation as ata } from "@solana/spl-token";
import { CU, PROTOCOL_DAO } from "@pm-amm/sdk";
import { devnetClient, explorerTx, loadKeypair } from "../src/config.js";
import { withdrawAll } from "../src/market.js";

const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const trader = loadKeypair("MECHA_TRADER_KEYPAIR");
const { connection, client } = devnetClient(house);
const DURATION_SECS = 310; // pm-AMM's minimum is over 300 s
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Attempt {
  attack: string;
  expected: string;
  signature: string;
  explorer: string;
  rejected: boolean;
  error: string;
  outcome?: string;
}

// Sends one instruction without simulating it first, so a rejection lands on chain, and reads back the error.
async function sendRaw(ix: TransactionInstruction | TransactionInstruction[], signer: Keypair): Promise<{ signature: string; err: unknown; logs: string[] }> {
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY }), ...[ix].flat());
  tx.feePayer = signer.publicKey;
  tx.recentBlockhash = (await connection.getLatestBlockhash("confirmed")).blockhash;
  tx.sign(signer);
  const signature = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: true });
  // web3.js throws when the transaction failed; a rejected transaction still lands, and is read back below.
  await connection.confirmTransaction(signature, "confirmed").catch(() => undefined);
  for (let i = 0; i < 10; i++) {
    const got = await connection.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (got) return { signature, err: got.meta?.err ?? null, logs: got.meta?.logMessages ?? [] };
    await sleep(1_000);
  }
  throw new Error(`transaction ${signature} not found`);
}

// The program's error from its log, as "MarketNotExpired (6003): Market has not expired yet".
function programError(logs: string[], err: unknown): string {
  const m = /Error Code: (\w+)\. Error Number: (\d+)\. Error Message: (.+?)\.?$/m.exec(logs.join("\n"));
  if (m) return `${m[1]} (${m[2]}): ${m[3]}`;
  return JSON.stringify(err);
}

const attempts: Attempt[] = [];
// `blocked` is true when the program refused the transaction. A claim on a losing side is not refused: the
// program settles it, pays nothing and burns the losing tokens, so for that attempt the test reads the
// payout from the program's log ("Settled: 0 USDC paid, … losing burned").
async function attack(attackName: string, expected: string, ix: TransactionInstruction, signer: Keypair, paysNothing = false) {
  const { signature, err, logs } = await sendRaw(ix, signer);
  const settled = logs.map((l) => /Settled: (\d+) USDC paid, (\d+) losing burned/.exec(l)).find(Boolean);
  const blocked = paysNothing ? err !== null || settled?.[1] === "0" : err !== null;
  const outcome =
    paysNothing && settled && err === null
      ? `Paid nothing on chain: the program settled 0 mUSDC and burned ${(Number(settled[2]) / 1e6).toFixed(2)} losing tokens`
      : undefined;
  const a = { attack: attackName, expected, signature, explorer: explorerTx(signature), rejected: blocked, error: programError(logs, err), outcome };
  attempts.push(a);
  console.log(`${a.rejected ? "BLOCKED" : "ACCEPTED (!)"}  ${attackName}\n  ${outcome ?? a.error}\n  ${a.explorer}\n`);
}

// A market for the test, seeded at 1% by the house, and a real cover bought by the trader.
const created = await client.send.createMarket({
  name: "Mecha attack test",
  durationSecs: DURATION_SECS,
  initialPriceBps: 100,
  depositUsdc: 50,
});
const market = new PublicKey(created.marketPda);
const m = (await client.fetchMarket(market))!;
const endTs = Number(m.endTs.toString());
console.log("market", market.toBase58(), explorerTx(created.signature));

const buy = await sendRaw([
  // The trader's token accounts for this market, as the app's buy creates them.
  ...[m.yesMint, m.noMint, m.collateralMint].map((mint) => ata(trader.publicKey, trader.publicKey, mint)),
  ata(trader.publicKey, new PublicKey(PROTOCOL_DAO), m.collateralMint),
  ata(trader.publicKey, m.authority, m.collateralMint),
  await client.ix.swap({ signer: trader.publicKey, market, direction: "usdcToYes", amountIn: 100_000, minOutput: 1, creatorAuthority: m.authority }),
], trader);
if (buy.err) throw new Error(`the trader's legitimate buy failed: ${JSON.stringify(buy.err)}`);
console.log("trader buys cover (allowed)", explorerTx(buy.signature), "\n");

await attack(
  "The house resolves the market before the cover window ends",
  "rejected: pm-AMM lets even the creator resolve only after the market ends",
  await client.ix.resolveMarket({ signer: house.publicKey, market, side: "no" }),
  house,
);
await attack(
  "A wallet that did not create the market resolves it",
  "rejected: only the market's creator can resolve it",
  await client.ix.resolveMarket({ signer: trader.publicKey, market, side: "yes" }),
  trader,
);

const freezeSig = await withdrawAll(client, market, house.publicKey);
console.log("house stops selling: pulls all its liquidity (allowed)", freezeSig && explorerTx(freezeSig), "\n");
await attack(
  "A trader buys cover after the house stopped selling, with the price at the level",
  "rejected: no liquidity is left to buy from",
  await client.ix.swap({ signer: trader.publicKey, market, direction: "usdcToYes", amountIn: 1_000_000, minOutput: 1, creatorAuthority: m.authority }),
  trader,
);

const wait = endTs - Date.now() / 1000 + 3;
console.log(`waiting ${Math.ceil(wait)} s for the market to end, then the house resolves it NO (no touch)`);
await sleep(Math.max(wait, 0) * 1000);
const resolveSig = await client.send.resolveMarket(market, "no");
console.log("house resolves NO after the end (allowed)", explorerTx(resolveSig), "\n");

await attack(
  "A trader claims a payout on a cover that lost",
  "pays nothing: the cover's YES tokens are worth nothing after a NO",
  await client.ix.claimWinnings({ signer: trader.publicKey, market }),
  trader,
  true,
);
const settle = await client.send.claimWinnings(market).catch((e) => `nothing to redeem: ${(e as Error).message.slice(0, 60)}`);
console.log("house redeems its side", settle.startsWith("nothing") ? settle : explorerTx(settle));

const date = new Date().toISOString().slice(0, 10);
mkdirSync("results", { recursive: true });
const out = {
  date,
  market: market.toBase58(),
  createMarket: explorerTx(created.signature),
  legitimateBuy: explorerTx(buy.signature),
  houseStopsSelling: freezeSig && explorerTx(freezeSig),
  resolveNo: explorerTx(resolveSig),
  attempts,
};
writeFileSync(`results/attacks-${date}.json`, JSON.stringify(out, null, 2));
console.log(`\n${attempts.filter((a) => a.rejected).length} of ${attempts.length} blocked on chain. Saved results/attacks-${date}.json`);
if (attempts.some((a) => !a.rejected)) process.exit(1);
