// How much pool liquidity keeps the executable premium near the pool price, for a 100 USDC payout.
import { quoteCover, seededPool } from "../src/amm.js";

const payout = 100;
const prices = [0.005, 0.01, 0.02];
const deposits = [200, 1_000, 5_000, 20_000, 100_000, 500_000];

console.log("price  deposit   premium  effPrice  markup");
for (const p of prices) {
  for (const d of deposits) {
    const q = quoteCover(seededPool(d, p), payout, p);
    const prem = Number.isFinite(q.premium) ? q.premium.toFixed(2).padStart(8) : "     n/a";
    console.log(
      `${(p * 100).toFixed(1).padStart(4)}%  ${String(d).padStart(7)}  ${prem}  ${(q.effectivePrice * 100).toFixed(2).padStart(7)}%  ${q.markup.toFixed(2)}x`
    );
  }
}
