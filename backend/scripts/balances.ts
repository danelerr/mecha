// Devnet SOL and mUSDC of the house and test trader keypairs (those set), and of any addresses given.
//   npx tsx scripts/balances.ts [address ...]
import { Connection, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { DEVNET_RPC, MUSDC, loadKeypair } from "../src/config.js";

const wallets: [string, PublicKey][] = [];
for (const v of ["MECHA_HOUSE_KEYPAIR", "MECHA_TRADER_KEYPAIR"]) {
  if (process.env[v]) wallets.push([v, loadKeypair(v).publicKey]);
}
for (const a of process.argv.slice(2)) wallets.push(["address", new PublicKey(a)]);

const connection = new Connection(DEVNET_RPC, "confirmed");
for (const [label, pk] of wallets) {
  const sol = (await connection.getBalance(pk)) / 1e9;
  let usdc = 0;
  try { usdc = Number((await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(MUSDC, pk))).value.uiAmount); } catch {}
  console.log(label, pk.toBase58(), `${sol} SOL`, `${usdc} mUSDC`);
}
