// Resolves replay markets whose cover the API lost in a restart, before covers were published on chain
// (src/recover.ts). A 3 December replay always plays the 12:10 touch at 62.35 within its window, so the keeper
// would have resolved YES: this publishes the touch memo it missed, saying it is late, then resolves the market
// and settles the house's side, as the keeper does.
//   npx tsx scripts/resolve-orphans.ts <market> [...]
import { PublicKey } from "@solana/web3.js";
import { devnetClient, loadKeypair } from "../src/config.js";
import { publishMemo, touchMemo } from "../src/keeper.js";
import { withdrawAll } from "../src/market.js";
import { loadReplay } from "../src/replay.js";

const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const { client, connection } = devnetClient(house);
const replay = loadReplay("sol-2026-12-03");
const name = (bytes: number[]) => Buffer.from(bytes).toString("utf8").replace(/\0+$/, "");

for (const addr of process.argv.slice(2)) {
  const market = new PublicKey(addr);
  const m = await client.fetchMarket(market);
  if (!m || m.resolved) {
    console.log(addr, m ? "already resolved" : "not found");
    continue;
  }
  const label = name(m.name as unknown as number[]);
  const level = Number(/SOL<=([\d.]+)/.exec(label)?.[1]);
  if (!label.endsWith("replay") || !level || Date.now() / 1000 < Number(m.endTs)) {
    console.log(addr, `skipped: "${label}" ends ${new Date(Number(m.endTs) * 1000).toISOString()}`);
    continue;
  }
  // The replay plays 07:00 to 15:00 over the window, so 12:10 falls 310 of its 480 minutes in.
  const start = Number(m.startTs) * 1000;
  const touch = {
    at: Math.round(start + (310 / 480) * (Number(m.endTs) * 1000 - start)),
    price: 62.35,
    source: `replay: ${replay.source}, 2026-12-03T12:10:00.000Z; published late, after a server restart lost this cover`,
  };
  const memo = await publishMemo(connection, house, touchMemo({ market: addr, level }, touch));
  const withdrew = await withdrawAll(client, market, house.publicKey).catch((e) => `withdraw failed: ${String(e.message).slice(0, 80)}`);
  const resolved = await client.send.resolveMarket(market, "yes");
  const settled = await client.send.claimWinnings(market).catch((e) => `nothing to redeem: ${String(e.message).slice(0, 80)}`);
  console.log(addr, JSON.stringify({ memo, withdrew, resolved, settled }));
}
