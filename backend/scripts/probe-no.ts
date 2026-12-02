import { estimateSwapOutput } from "@pm-amm/sdk/math";
import { seededPool } from "../src/amm.js";
const pool = seededPool(200, 0.01);
for (const usdc of [0.1, 0.5, 1, 2, 5]) {
  const r = estimateSwapOutput(pool.reserveYes, pool.reserveNo, pool.lEff, usdc * 0.98, "no");
  console.log(usdc, "USDC -> NO", r.output.toFixed(4), "priceAfter", r.priceAfter.toFixed(5), "impact", r.priceImpact.toFixed(5));
}
