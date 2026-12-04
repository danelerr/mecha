// Prints the on-chain resolution of the markets given as arguments (winningSide: 1 = YES, 2 = NO).
import { PublicKey } from "@solana/web3.js";
import { devnetClient, loadKeypair } from "../src/config.js";

const { client } = devnetClient(loadKeypair("MECHA_HOUSE_KEYPAIR"));
for (const id of process.argv.slice(2)) {
  const m = await client.fetchMarket(new PublicKey(id));
  console.log(id.slice(0, 6), "resolved", m?.resolved, "winningSide", m?.winningSide);
}
