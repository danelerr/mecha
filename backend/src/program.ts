// Mecha's cover program (program/src/lib.rs), deployed on devnet. The program creates each cover's pm-AMM market
// with its own address as the market's authority, records the keeper's touch, and resolves by that record: YES if
// a touch was recorded before the end, NO otherwise. The house only funds the market and reports touches.
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
  type Connection,
  type Keypair,
} from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import type { PmAmmClient } from "@pm-amm/sdk";
import { MUSDC } from "./config.js";

export const MECHA_PROGRAM = new PublicKey(process.env.MECHA_PROGRAM_ID ?? "EAdJK7DYWgqE4XTuGCWU7p926Buz6UE9BXf2AyqTs6yg");
export const PM_AMM_PROGRAM = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
export const programAuthority = PublicKey.findProgramAddressSync([Buffer.from("authority")], MECHA_PROGRAM)[0];
export const coverPda = (market: PublicKey) => PublicKey.findProgramAddressSync([Buffer.from("cover"), market.toBuffer()], MECHA_PROGRAM)[0];

const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: number | bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const i64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(n)); return b; };

// The house opens the market through the program, funds it, and makes sure the authority can receive the
// creator's share of swap fees (pm-AMM sends it to the authority's mUSDC account).
export async function createCoverMarket(
  connection: Connection,
  client: PmAmmClient,
  house: Keypair,
  p: { name: string; durationSecs: number; initialPriceBps: number; depositUsdc: number },
) {
  const marketId = Math.floor(Math.random() * 2 ** 48);
  const market = client.marketPda(marketId);
  const endTs = Math.floor(Date.now() / 1000) + p.durationSecs;
  const init = await client.ix.initializeMarket({ authority: programAuthority, marketId, endTs, name: p.name, initialPriceBps: p.initialPriceBps, collateralMint: MUSDC });
  const name = Buffer.from(p.name, "utf8");
  const create = new TransactionInstruction({
    programId: MECHA_PROGRAM,
    keys: [
      { pubkey: house.publicKey, isSigner: true, isWritable: true },
      { pubkey: programAuthority, isSigner: false, isWritable: true },
      { pubkey: coverPda(market), isSigner: false, isWritable: true },
      { pubkey: PM_AMM_PROGRAM, isSigner: false, isWritable: false },
      ...init.keys.slice(1).map((k) => ({ ...k, isSigner: false })),
    ],
    data: Buffer.concat([Buffer.from([0]), u64(marketId), i64(endTs), u16(p.initialPriceBps), u32(name.length), name]),
  });
  const authorityUsdc = getAssociatedTokenAddressSync(MUSDC, programAuthority, true);
  const deposit = await client.ix.depositLiquidity({ signer: house.publicKey, market, amount: BigInt(Math.round(p.depositUsdc * 1e6)), collateralMint: MUSDC });
  const signature = await sendAndConfirmTransaction(
    connection,
    new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
      createAssociatedTokenAccountIdempotentInstruction(house.publicKey, authorityUsdc, programAuthority, MUSDC),
      create,
      deposit,
    ),
    [house],
  );
  return { marketId, marketPda: market.toBase58(), signature };
}

// The keeper records the touch; the program refuses it after the end, and refuses a second one.
export async function reportTouch(connection: Connection, house: Keypair, market: PublicKey, price: number, atMs: number) {
  const ix = new TransactionInstruction({
    programId: MECHA_PROGRAM,
    keys: [
      { pubkey: house.publicKey, isSigner: true, isWritable: false },
      { pubkey: coverPda(market), isSigner: false, isWritable: true },
    ],
    data: Buffer.concat([Buffer.from([1]), u64(Math.round(price * 1e6)), i64(Math.floor(atMs / 1000))]),
  });
  return sendAndConfirmTransaction(connection, new Transaction().add(ix), [house]);
}

// Anyone can send this after the end; the program picks the side from its record.
export function resolveIx(market: PublicKey) {
  return new TransactionInstruction({
    programId: MECHA_PROGRAM,
    keys: [
      { pubkey: coverPda(market), isSigner: false, isWritable: true },
      { pubkey: programAuthority, isSigner: false, isWritable: false },
      { pubkey: PM_AMM_PROGRAM, isSigner: false, isWritable: false },
      { pubkey: market, isSigner: false, isWritable: true },
    ],
    data: Buffer.from([2]),
  });
}

export async function resolveCover(connection: Connection, payer: Keypair, market: PublicKey) {
  return sendAndConfirmTransaction(connection, new Transaction().add(resolveIx(market)), [payer]);
}

export interface CoverOnChain {
  market: PublicKey;
  endTs: number;
  touched: boolean;
  touchPrice: number;
  touchTs: number;
  resolved: boolean;
}

export async function fetchCoverRecord(connection: Connection, market: PublicKey): Promise<CoverOnChain | null> {
  const info = await connection.getAccountInfo(coverPda(market));
  if (!info || info.data.length < 67 || info.data.subarray(0, 8).toString() !== "mechacov") return null;
  const d = info.data;
  return {
    market: new PublicKey(d.subarray(8, 40)),
    endTs: Number(d.readBigInt64LE(40)),
    touched: d[48] === 1,
    touchPrice: Number(d.readBigUInt64LE(49)) / 1e6,
    touchTs: Number(d.readBigInt64LE(57)),
    resolved: d[65] === 1,
  };
}

