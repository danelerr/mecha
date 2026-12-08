// Devnet only. pm-AMM runs the same program id on mainnet, so the RPC and the collateral mint
// are pinned to devnet here, and the keypairs below must never hold mainnet funds.
import { readFileSync } from "node:fs";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";

// A dedicated devnet RPC (MECHA_DEVNET_RPC) keeps the public one's rate limits away from buys and claims. The
// public RPC stays for the audit, which needs getProgramAccounts (not on some providers' free tiers).
export const PUBLIC_DEVNET_RPC = "https://api.devnet.solana.com";
export const DEVNET_RPC = process.env.MECHA_DEVNET_RPC || PUBLIC_DEVNET_RPC; // empty means the public RPC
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

// Confirmations arrive over a websocket subscription (signatureSubscribe), which some dedicated RPCs don't serve
// (Alchemy answers "Method 'signatureSubscribe' not found"), so they always come from the public devnet websocket.
export const DEVNET_WS = process.env.MECHA_DEVNET_WS || "wss://api.devnet.solana.com";
export const devnetConnection = (rpc = DEVNET_RPC) => new Connection(rpc, { commitment: "confirmed", wsEndpoint: DEVNET_WS });

export function devnetClient(signer: Keypair, rpc = DEVNET_RPC) {
  const connection = devnetConnection(rpc);
  const provider = new AnchorProvider(connection, new Wallet(signer), { commitment: "confirmed" });
  return { connection, client: PmAmmClient.fromProvider(provider, PM_AMM_PROGRAM_ID, MUSDC) };
}

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
