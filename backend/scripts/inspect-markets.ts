// Prints what the chain says about the given markets: end, resolution, and the outcome token names.
import { PublicKey } from "@solana/web3.js";
import { devnetClient, loadKeypair } from "../src/config.js";

const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const { client, connection } = devnetClient(house);
for (const addr of process.argv.slice(2)) {
  const m = await client.fetchMarket(new PublicKey(addr));
  const sigs = await connection.getSignaturesForAddress(new PublicKey(addr), { limit: 50 });
  const first = sigs[sigs.length - 1];
  console.log(addr, JSON.stringify({ name: (m as any)?.name ?? (m as any)?.question, endTs: Number(m?.endTs), resolved: m?.resolved, winningSide: m?.winningSide, txs: sigs.length, opened: first && new Date(first.blockTime! * 1000).toISOString() }));
  if (addr === process.argv[2]) console.log(Object.keys(m ?? {}).join(","));
}
