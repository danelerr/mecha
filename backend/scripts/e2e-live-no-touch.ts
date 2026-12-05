// End-to-end test of the case that does not pay: buy a live cover whose level sits far under the SOL mark
// (Phoenix), let the window run out without a touch, and record the keeper's NO resolution. The trader keeps
// nothing; the house keeps the premium. MARKET resumes watching a cover bought earlier.
import { explorerTx } from "../src/config.js";
import { call, signAndSend, trader, waitForResolution } from "./lib.js";

const DISTANCE = Number(process.env.DISTANCE ?? 0.15);
const DURATION_SECS = Number(process.env.DURATION_SECS ?? 3600);

let market = process.env.MARKET;
if (!market) {
  const opened = await call("/cover", {
    trader: trader.publicKey.toBase58(),
    distance: DISTANCE,
    hours: Math.max(1, Math.round(DURATION_SECS / 3600)),
    durationSecs: DURATION_SECS,
    payout: 20,
    mode: "live",
  });
  console.log("cover", opened.cover.market, "start", opened.cover.startPrice, "level", opened.cover.level, "premium", opened.cover.premium);
  const buySig = await signAndSend(opened.transaction);
  await call("/cover/bought", { market: opened.cover.market, signature: buySig });
  console.log("bought", explorerTx(buySig));
  market = opened.cover.market as string;
}

const status = await waitForResolution(market, 30_000);
console.log("\ntouch:", status.touch ?? null, "\nlowest:", status.lowest, "\nresolved:", status.resolved);
