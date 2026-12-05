// Devnet only. pm-AMM runs the same program id on mainnet, so the RPC and the collateral mint
// are pinned to devnet here, and the keypairs below must never hold mainnet funds.
import { readFileSync } from "node:fs";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";

export const DEVNET_RPC = process.env.MECHA_DEVNET_RPC || "https://api.devnet.solana.com"; // empty means the public RPC
export const PM_AMM_PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
export const MUSDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"); // devnet mUSDC, 6 decimals
export const MUSDC_FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";
export const PHOENIX_API = "https://perp-api.phoenix.trade";

// The variable holds the path of a keypair file or, on a host without files, the keypair's JSON array itself.
export function loadKeypair(envVar: string): Keypair {
  const value = process.env[envVar]?.trim();
  if (!value) throw new Error(`Set ${envVar} to the path of a devnet-only keypair file, or its JSON array`);
  const json = value.startsWith("[") ? value : readFileSync(value, "utf8");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(json)));
}

export function devnetClient(signer: Keypair) {
  const connection = new Connection(DEVNET_RPC, "confirmed");
  const provider = new AnchorProvider(connection, new Wallet(signer), { commitment: "confirmed" });
  return { connection, client: PmAmmClient.fromProvider(provider, PM_AMM_PROGRAM_ID, MUSDC) };
}

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
