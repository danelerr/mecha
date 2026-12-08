// Deploys program/target/deploy/mecha_cover.so with the upgradeable loader, instruction by instruction. The last
// Solana CLI built for Windows (1.18) checks the ELF locally and cannot read SBPF v3, which devnet now requires.
//   MECHA_HOUSE_KEYPAIR=... MECHA_PROGRAM_KEYPAIR=... npx tsx scripts/deploy-program.ts [path to .so]
import { readFileSync } from "node:fs";
import {
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_CLOCK_PUBKEY,
  SYSVAR_RENT_PUBKEY,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { devnetConnection, loadKeypair } from "../src/config.js";

const LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const payer = loadKeypair("MECHA_HOUSE_KEYPAIR");
const program = loadKeypair("MECHA_PROGRAM_KEYPAIR");
const so = readFileSync(process.argv[2] ?? "../program/target/deploy/mecha_cover.so");
const connection = devnetConnection();
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const fee = ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 10_000 });

// 1. Buffer account, owned by the loader, initialized with the house as authority.
const buffer = Keypair.generate();
const bufferSize = 37 + so.length;
await sendAndConfirmTransaction(
  connection,
  new Transaction().add(
    fee,
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: buffer.publicKey,
      lamports: await connection.getMinimumBalanceForRentExemption(bufferSize),
      space: bufferSize,
      programId: LOADER,
    }),
    new TransactionInstruction({
      programId: LOADER,
      keys: [
        { pubkey: buffer.publicKey, isSigner: false, isWritable: true },
        { pubkey: payer.publicKey, isSigner: false, isWritable: false },
      ],
      data: u32(0),
    }),
  ),
  [payer, buffer],
);
console.log("buffer", buffer.publicKey.toBase58(), so.length, "bytes");

// 2. Write the ELF in chunks, a few transactions at a time.
const CHUNK = 900;
const offsets: number[] = [];
for (let o = 0; o < so.length; o += CHUNK) offsets.push(o);
const write = (offset: number) => {
  const bytes = so.subarray(offset, offset + CHUNK);
  return sendAndConfirmTransaction(
    connection,
    new Transaction().add(
      fee,
      new TransactionInstruction({
        programId: LOADER,
        keys: [
          { pubkey: buffer.publicKey, isSigner: false, isWritable: true },
          { pubkey: payer.publicKey, isSigner: true, isWritable: false },
        ],
        data: Buffer.concat([u32(1), u32(offset), u64(bytes.length), bytes]),
      }),
    ),
    [payer],
  );
};
for (let i = 0; i < offsets.length; i += 8) {
  const batch = offsets.slice(i, i + 8);
  for (let tries = 0; ; tries++) {
    const results = await Promise.allSettled(batch.map(write));
    const failed = batch.filter((_, k) => results[k]!.status === "rejected");
    if (!failed.length) break;
    if (tries >= 4) throw new Error(`write failed at ${failed.join(",")}: ${String((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).slice(0, 200)}`);
    batch.splice(0, batch.length, ...failed);
  }
  process.stdout.write(`\rwritten ${Math.min(i + 8, offsets.length)}/${offsets.length}`);
}
console.log();

// 3. Program account and deploy, with room to grow by half for upgrades.
const maxDataLen = Math.ceil(so.length * 1.5);
const [programData] = PublicKey.findProgramAddressSync([program.publicKey.toBuffer()], LOADER);
const sig = await sendAndConfirmTransaction(
  connection,
  new Transaction().add(
    fee,
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: program.publicKey,
      lamports: await connection.getMinimumBalanceForRentExemption(36),
      space: 36,
      programId: LOADER,
    }),
    new TransactionInstruction({
      programId: LOADER,
      keys: [
        { pubkey: payer.publicKey, isSigner: true, isWritable: true },
        { pubkey: programData, isSigner: false, isWritable: true },
        { pubkey: program.publicKey, isSigner: false, isWritable: true },
        { pubkey: buffer.publicKey, isSigner: false, isWritable: true },
        { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
        { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      ],
      data: Buffer.concat([u32(2), u64(maxDataLen)]),
    }),
  ),
  [payer, program],
);
console.log("deployed", program.publicKey.toBase58(), sig);
