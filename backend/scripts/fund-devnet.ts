// Devnet only: send a little devnet SOL from the house wallet to a test wallet so it can pay fees.
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { devnetClient, explorerTx, loadKeypair } from "../src/config.js";

const [to, solArg] = process.argv.slice(2);
if (!to) throw new Error("usage: fund-devnet <address> [sol]");
const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const { connection } = devnetClient(house);
const lamports = Math.round(Number(solArg ?? 0.1) * LAMPORTS_PER_SOL);
const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: house.publicKey, toPubkey: new PublicKey(to), lamports }));
console.log(explorerTx(await sendAndConfirmTransaction(connection, tx, [house])));
console.log("balance", (await connection.getBalance(new PublicKey(to))) / LAMPORTS_PER_SOL, "SOL");
