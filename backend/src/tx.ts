// Unsigned transactions for the trader's wallet to sign. The SDK's send.swap and send.claimWinnings can only
// sign with the provider's own wallet, so these build the same instructions for the trader instead. `ata`
// creates a token account when it is missing and does nothing otherwise; the trader pays the rent.
import { ComputeBudgetProgram, type Connection, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstructionWithDerivation as ata } from "@solana/spl-token";
import { CU, PROTOCOL_DAO, type PmAmmClient } from "@pm-amm/sdk";

async function loadMarket(client: PmAmmClient, market: PublicKey) {
  const m = await client.fetchMarket(market);
  if (!m) throw new Error(`market ${market.toBase58()} not found`);
  return m;
}

// Wallets simulate at "finalized" before sending, and a "confirmed" blockhash is not in the finalized bank
// for its first ~15 seconds on devnet, so a quick approval failed. A finalized one leaves ~45 s to approve.
async function unsigned(connection: Connection, payer: PublicKey, ixs: TransactionInstruction[]) {
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY }), ...ixs);
  tx.feePayer = payer;
  tx.recentBlockhash = (await connection.getLatestBlockhash("finalized")).blockhash;
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
}

export async function buildBuyCoverTx(
  connection: Connection,
  client: PmAmmClient,
  market: PublicKey,
  trader: PublicKey,
  premiumMicro: number,
  minYesMicro: number
): Promise<string> {
  const m = await loadMarket(client, market);
  return unsigned(connection, trader, [
    ...[m.yesMint, m.noMint, m.collateralMint].map((mint) => ata(trader, trader, mint)),
    ata(trader, new PublicKey(PROTOCOL_DAO), m.collateralMint),
    ata(trader, m.authority, m.collateralMint),
    await client.ix.swap({
      signer: trader,
      market,
      direction: "usdcToYes",
      amountIn: premiumMicro,
      minOutput: minYesMicro,
      creatorAuthority: m.authority,
    }),
  ]);
}

// The trader's claim after a market resolves: redeems the winning tokens for mUSDC.
export async function buildClaimTx(connection: Connection, client: PmAmmClient, market: PublicKey, trader: PublicKey): Promise<string> {
  const m = await loadMarket(client, market);
  return unsigned(connection, trader, [
    ...[m.yesMint, m.noMint, m.collateralMint].map((mint) => ata(trader, trader, mint)),
    await client.ix.claimWinnings({ signer: trader, market }),
  ]);
}
