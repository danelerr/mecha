import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { devnetClient, loadKeypair, MUSDC } from "../src/config.js";
for (const v of ["MECHA_HOUSE_KEYPAIR", "MECHA_TRADER_KEYPAIR"]) {
  const kp = loadKeypair(v);
  const { connection } = devnetClient(kp);
  const sol = (await connection.getBalance(kp.publicKey)) / 1e9;
  let usdc = 0;
  try { usdc = Number((await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(MUSDC, kp.publicKey))).value.uiAmount); } catch {}
  console.log(v, kp.publicKey.toBase58(), `${sol} SOL`, `${usdc} mUSDC`);
}
