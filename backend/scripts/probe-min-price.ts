// Find the lowest initialPriceBps that initialize_market accepts, by simulation only (nothing is sent).
import { Transaction } from "@solana/web3.js";
import { randomU48 } from "@pm-amm/sdk";
import { devnetClient, loadKeypair } from "../src/config.js";

const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const { connection, client } = devnetClient(house);
const endTs = Math.floor(Date.now() / 1000) + 3600;
for (const bps of [1, 10, 25, 50, 75, 99, 100, 101]) {
  const ix = await client.ix.initializeMarket({ authority: house.publicKey, marketId: randomU48(), endTs, name: "probe", initialPriceBps: bps });
  const tx = new Transaction().add(ix);
  tx.feePayer = house.publicKey;
  tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  tx.sign(house);
  const sim = await connection.simulateTransaction(tx);
  const err = sim.value.logs?.find((l) => l.includes("Error Message")) ?? (sim.value.err ? JSON.stringify(sim.value.err) : "ok");
  console.log(bps, "bps ->", err);
}
