// Finds real SOL wicks for the replay mode: 8-hour windows where the low touched at least `drop` below the
// open and the window still closed near the open (the price recovered). Binance SOLUSDT hourly candles.
import { fetchHourlyCandles } from "../src/history.js";

const drop = Number(process.argv[2] ?? 0.077);
const hours = 8;
const candles = await fetchHourlyCandles("SOLUSDT", 365);
const found: { start: string; open: number; low: number; close: number; dropPct: number; closePct: number }[] = [];
for (let i = 0; i + hours <= candles.length; i++) {
  const w = candles.slice(i, i + hours);
  const open = w[0]!.open;
  const low = Math.min(...w.map((c) => c.low));
  const close = w[w.length - 1]!.close;
  if (low <= open * (1 - drop) && close >= open * (1 - 0.035)) {
    found.push({ start: new Date(w[0]!.openTime).toISOString(), open, low, close, dropPct: +((low / open - 1) * 100).toFixed(2), closePct: +((close / open - 1) * 100).toFixed(2) });
  }
}
// One line per distinct event: skip windows that start within 8 h of the previous one kept.
let last = 0;
for (const f of found) {
  const t = Date.parse(f.start);
  if (t - last >= hours * 3_600_000) { console.log(JSON.stringify(f)); last = t; }
}
console.log(`${found.length} windows, drop >= ${drop * 100}% and close within 3.5% of the open`);
