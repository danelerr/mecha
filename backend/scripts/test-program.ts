// End-to-end check of the cover program on devnet: open a market through it, try to resolve it as the house
// directly in pm-AMM (must fail), report a touch, try a second report (must fail), resolve before the end (must
// fail), then resolve after the end through the program, which must pick YES.
//   npx tsx scripts/test-program.ts
import { PublicKey } from "@solana/web3.js";
import { devnetClient, loadKeypair } from "../src/config.js";
import { createCoverMarket, fetchCoverRecord, reportTouch, resolveCover } from "../src/program.js";

const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const { client, connection } = devnetClient(house);
const expectFail = async (what: string, f: () => Promise<unknown>) => {
  try {
    await f();
    console.log(`FAIL: ${what} went through`);
    process.exitCode = 1;
  } catch (e) {
    const m = String((e as Error).message);
    console.log(`ok, refused: ${what} (${(/custom program error: 0x[0-9a-f]+|Error Code: \w+|Unauthorized|[A-Za-z]+Error/.exec(m) ?? [m.slice(0, 80)])[0]})`);
  }
};

const created = await createCoverMarket(connection, client, house, { name: "SOL<=62.52 program test", durationSecs: 320, initialPriceBps: 100, depositUsdc: 5 });
const market = new PublicKey(created.marketPda);
const m = await client.fetchMarket(market);
console.log("market", created.marketPda, "authority", m!.authority.toBase58(), "create", created.signature);
await expectFail("the house resolving in pm-AMM directly", () => client.send.resolveMarket(market, "no"));
await expectFail("resolving before the end", () => resolveCover(connection, house, market));
console.log("touch", await reportTouch(connection, house, market, 62.35, Date.now()));
await expectFail("a second touch report", () => reportTouch(connection, house, market, 70, Date.now()));
console.log("record", JSON.stringify(await fetchCoverRecord(connection, market)));
const wait = (Number(m!.endTs) + 3) * 1000 - Date.now();
console.log(`waiting ${Math.round(wait / 1000)} s for the end`);
await new Promise((r) => setTimeout(r, Math.max(0, wait)));
console.log("resolve", await resolveCover(connection, house, market));
const after = await client.fetchMarket(market);
console.log("resolved", after!.resolved, "winning side", after!.winningSide === 1 ? "YES" : after!.winningSide === 2 ? "NO" : after!.winningSide);
await expectFail("resolving twice", () => resolveCover(connection, house, market));
