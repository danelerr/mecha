// Quote check: price for SOL falling 7.7% (a 10x long's liquidation) over 4, 8 and 24 hours,
// and the executable premium for a 100 USDC payout at 10x and 50x pool liquidity.
import { fetchHourlyCandles } from "../src/history.js";
import { estimatePrice } from "../src/pricing.js";
import { quoteCover, seededPool } from "../src/amm.js";
import { markPrice } from "../src/phoenix.js";

const candles = await fetchHourlyCandles("SOLUSDT", 365);
console.log(`candles: ${candles.length}, Phoenix SOL mark: ${await markPrice("SOL")}`);
for (const hours of [4, 8, 24]) {
  const e = estimatePrice(candles, { distance: 0.077, hours });
  const pool10 = quoteCover(seededPool(1_000, e.quotedProbability), 100, e.quotedProbability);
  const pool50 = quoteCover(seededPool(5_000, e.quotedProbability), 100, e.quotedProbability);
  console.log(
    `${hours}h base ${(e.baseProbability * 100).toFixed(2)}% (${e.sample.hits}/${e.sample.windows}) ` +
      `volRatio ${e.volRatio.toFixed(2)} fair ${(e.fairProbability * 100).toFixed(2)}% ` +
      `quoted ${(e.quotedProbability * 100).toFixed(2)}% | premium/100: ` +
      `10x pool ${pool10.premium.toFixed(2)}  50x pool ${pool50.premium.toFixed(2)}`
  );
}
