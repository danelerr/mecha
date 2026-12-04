// The figures the pitch quotes, reproducible from public data: over the last 365 days of SOLUSDT hourly
// candles on Binance, how often SOL fell far enough within 8 hours to liquidate a 10x long (7.7% under the
// window's open), and how often it then came back.
//   npx tsx scripts/pitch-stats.ts
import { fetchHourlyCandles, touchFrequency } from "../src/history.js";

const DROP = Number(process.env.DROP ?? 0.077);
const HOURS = Number(process.env.HOURS ?? 8);
const candles = await fetchHourlyCandles("SOLUSDT", 365);
const first = new Date(candles[0]!.openTime).toISOString().slice(0, 10);
const last = new Date(candles[candles.length - 1]!.openTime).toISOString().slice(0, 10);

// Every hourly start (windows overlap): what the pricing uses.
const all = touchFrequency(candles, DROP, HOURS);

// Back-to-back 8-hour blocks (no overlap): "nights" a trader could have slept through.
let blocks = 0;
let touched = 0;
let recovered = 0;
for (let i = 0; i + HOURS <= candles.length; i += HOURS) {
  const open = candles[i]!.open;
  const level = open * (1 - DROP);
  blocks++;
  let hit = -1;
  for (let j = i; j < i + HOURS; j++) {
    if (candles[j]!.low <= level) {
      hit = j;
      break;
    }
  }
  if (hit < 0) continue;
  touched++;
  // Back above the level by the end of the block: an expiry-settled product would not have paid.
  if (candles[i + HOURS - 1]!.close > level) recovered++;
}

console.log(`SOLUSDT hourly, ${first} to ${last} (${candles.length} candles)`);
console.log(`Fall of ${(DROP * 100).toFixed(1)}% within ${HOURS} h, from every hourly start: ${all.hits} of ${all.windows} windows (${((all.hits / all.windows) * 100).toFixed(2)}%)`);
console.log(`Back-to-back ${HOURS}-hour blocks: ${touched} of ${blocks} touched the level; ${recovered} of those closed the block back above it`);
