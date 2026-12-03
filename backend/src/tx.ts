// Unsigned transactions for the trader's wallet to sign on the phone. Mirrors the SDK's send.swap,
// which can only sign with the provider's own wallet: compute budget, the token accounts the swap
// needs (created when missing, paid by the trader), then the swap itself.
import { ComputeBudgetProgram, type Connection, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { CU, PROTOCOL_DAO, type PmAmmClient } from "@pm-amm/sdk";

async function ataIfMissing(connection: Connection, payer: PublicKey, owner: PublicKey, mint: PublicKey, offCurve = false) {
  const ata = getAssociatedTokenAddressSync(mint, owner, offCurve);
  return (await connection.getAccountInfo(ata)) ? null : createAssociatedTokenAccountInstruction(payer, ata, owner, mint);
}

export async function buildBuyCoverTx(
  connection: Connection,
  client: PmAmmClient,
  market: PublicKey,
  trader: PublicKey,
  premiumMicro: number,
  minYesMicro: number
): Promise<string> {
  const m = await client.fetchMarket(market);
  if (!m) throw new Error(`market ${market.toBase58()} not found`);
  const ixs: TransactionInstruction[] = [ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY })];
  for (const mint of [m.yesMint, m.noMint, m.collateralMint]) {
    const ix = await ataIfMissing(connection, trader, trader, mint);
    if (ix) ixs.push(ix);
  }
  const daoAta = await ataIfMissing(connection, trader, new PublicKey(PROTOCOL_DAO), m.collateralMint, true);
  if (daoAta) ixs.push(daoAta);
  const creatorAta = await ataIfMissing(connection, trader, m.authority, m.collateralMint, true);
  if (creatorAta) ixs.push(creatorAta);
  ixs.push(
    await client.ix.swap({
      signer: trader,
      market,
      direction: "usdcToYes",
      amountIn: premiumMicro,
      minOutput: minYesMicro,
      creatorAuthority: m.authority,
    })
  );
  const tx = new Transaction().add(...ixs);
  tx.feePayer = trader;
  tx.recentBlockhash = (await connection.getLatestBlockhash("confirmed")).blockhash;
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
}

// The trader's claim after a market resolves: redeems the winning tokens for mUSDC.
export async function buildClaimTx(connection: Connection, client: PmAmmClient, market: PublicKey, trader: PublicKey): Promise<string> {
  const m = await client.fetchMarket(market);
  if (!m) throw new Error(`market ${market.toBase58()} not found`);
  const ixs: TransactionInstruction[] = [ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY })];
  for (const mint of [m.yesMint, m.noMint, m.collateralMint]) {
    const ix = await ataIfMissing(connection, trader, trader, mint);
    if (ix) ixs.push(ix);
  }
  ixs.push(await client.ix.claimWinnings({ signer: trader, market }));
  const tx = new Transaction().add(...ixs);
  tx.feePayer = trader;
  tx.recentBlockhash = (await connection.getLatestBlockhash("confirmed")).blockhash;
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
}
