// End-to-end test of the case that pays: buy a replay cover, wait for the keeper to see the wick and resolve,
// then claim. MARKET resumes a cover bought earlier.
import { explorerTx } from "../src/config.js";
import { call, musdc, signAndSend, trader, waitForResolution } from "./lib.js";

const before = await musdc();
let market = process.env.MARKET;
if (!market) {
  const opened = await call("/cover", { trader: trader.publicKey.toBase58(), distance: 0.077, hours: 8, payout: 20, mode: "replay" });
  console.log("cover", opened.cover.market, "level", opened.cover.level, "premium", opened.cover.premium);
  const buySig = await signAndSend(opened.transaction);
  await call("/cover/bought", { market: opened.cover.market, signature: buySig });
  console.log("bought", explorerTx(buySig));
  market = opened.cover.market as string;
}

const status = await waitForResolution(market, 10_000);
console.log("\ntouch:", status.touch, "\nresolved:", status.resolved);
const claim = await call("/claim", { market, trader: trader.publicKey.toBase58() });
const claimSig = await signAndSend(claim.transaction);
console.log("claimed", explorerTx(claimSig), "mUSDC change", +((await musdc()) - before).toFixed(6));
