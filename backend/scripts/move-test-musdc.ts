// Devnet only: moves test mUSDC from the test trader keypair to the house keypair, when the faucet is rate
// limited and the house is short of liquidity to seed new cover markets.
import { Connection, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { createTransferInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { DEVNET_RPC, MUSDC, explorerTx, loadKeypair } from "../src/config.js";

const amount = Number(process.env.AMOUNT ?? 600);
const from = loadKeypair("MECHA_TRADER_KEYPAIR");
const to = loadKeypair("MECHA_HOUSE_KEYPAIR");
const connection = new Connection(DEVNET_RPC, "confirmed");
const tx = new Transaction().add(
  createTransferInstruction(
    getAssociatedTokenAddressSync(MUSDC, from.publicKey),
    getAssociatedTokenAddressSync(MUSDC, to.publicKey),
    from.publicKey,
    BigInt(Math.round(amount * 1e6)),
  ),
);
console.log("moved", amount, "mUSDC", explorerTx(await sendAndConfirmTransaction(connection, tx, [from])));
