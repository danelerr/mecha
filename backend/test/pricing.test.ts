import assert from "node:assert/strict";
import { test } from "node:test";
import { type Candle, realisedVol, touchFrequency } from "../src/history.js";
import { estimatePrice, LOAD, PRICE_FLOOR } from "../src/pricing.js";

const HOUR = 3_600_000;

// Hourly candles that wiggle around 100 by ±amp, so volatility is never zero. `drops` puts a candle's low
// that far under its open at the given index.
function series(n: number, amp: (i: number) => number, drops: Record<number, number> = {}): Candle[] {
  const out: Candle[] = [];
  let prev = 100;
  for (let i = 0; i < n; i++) {
    const close = 100 * (1 + (i % 2 === 0 ? amp(i) : -amp(i)));
    const open = prev;
    const low = Math.min(open, close) * (1 - (drops[i] ?? 0));
    out.push({ openTime: i * HOUR, open, high: Math.max(open, close), low, close });
    prev = close;
  }
  return out;
}

test("touchFrequency counts every window whose low reaches the drop", () => {
  const flat = Array.from({ length: 10 }, (_, i): Candle => ({ openTime: i * HOUR, open: 100, high: 100, low: 100, close: 100 }));
  flat[5] = { ...flat[5]!, low: 90 };
  // 3-hour windows start at 0..7; the ones starting at 3, 4 and 5 contain the 90 low.
  assert.deepEqual(touchFrequency(flat, 0.05, 3), { hits: 3, windows: 8 });
  assert.deepEqual(touchFrequency(flat, 0.11, 3), { hits: 0, windows: 8 });
});

test("realisedVol doubles when the moves double", () => {
  const calm = series(200, () => 0.005);
  const wild = series(200, () => 0.01);
  const ratio = realisedVol(wild, 199) / realisedVol(calm, 199);
  assert.ok(Math.abs(ratio - 2) < 0.05, `ratio ${ratio}`);
});

test("a quiet history is priced at the floor", () => {
  const quiet = series(24 * 60, () => 0.002);
  const p = estimatePrice(quiet, { distance: 0.077, hours: 8 });
  assert.equal(p.fairProbability, 0);
  assert.equal(p.quotedProbability, PRICE_FLOOR);
});

test("the quoted price is the estimate times the margin, capped at 50%", () => {
  const drops: Record<number, number> = {};
  for (let i = 30; i < 24 * 60; i += 30) drops[i] = 0.1;
  const p = estimatePrice(series(24 * 60, () => 0.002, drops), { distance: 0.077, hours: 8 });
  assert.ok(p.fairProbability > PRICE_FLOOR / LOAD, `fair ${p.fairProbability}`);
  assert.ok(Math.abs(p.quotedProbability - p.fairProbability * LOAD) < 1e-12);

  const always: Record<number, number> = {};
  for (let i = 0; i < 24 * 60; i++) always[i] = 0.1;
  assert.equal(estimatePrice(series(24 * 60, () => 0.002, always), { distance: 0.077, hours: 8 }).quotedProbability, 0.5);
});

test("a more volatile last week brings the barrier closer and the price up", () => {
  const n = 24 * 60;
  const drops: Record<number, number> = {};
  for (let i = 25; i < n; i += 50) drops[i] = 0.06; // 6% drops: under a 7.7% barrier, over a closer one
  const calm = estimatePrice(series(n, () => 0.002, drops), { distance: 0.077, hours: 8 });
  const hot = estimatePrice(series(n, (i) => (i >= n - 7 * 24 ? 0.006 : 0.002), drops), { distance: 0.077, hours: 8 });
  assert.ok(hot.volRatio > 1.5, `volRatio ${hot.volRatio}`);
  assert.ok(hot.adjustedDistance < 0.06, `adjusted ${hot.adjustedDistance}`);
  assert.ok(hot.fairProbability > calm.fairProbability);
});
