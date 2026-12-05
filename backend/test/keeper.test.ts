import assert from "node:assert/strict";
import { test } from "node:test";
import { assess, CLOSE_BEFORE_END_SECS, FREEZE_BUFFER, touchMemo } from "../src/keeper.js";
import { loadReplay, replayLowBetween } from "../src/replay.js";

const level = 62.52;
const endTs = 10_000;
const open = { level, endTs };

test("far from the level, the keeper only watches", () => {
  assert.deepEqual(assess(open, 66, endTs - 600), { touched: false, freeze: null });
});

test("inside the buffer, the house stops selling before the touch", () => {
  const price = level * (1 + FREEZE_BUFFER) - 0.01;
  assert.deepEqual(assess(open, price, endTs - 600), { touched: false, freeze: "near-barrier" });
});

test("at the level it is a touch, even exactly at it", () => {
  assert.equal(assess(open, level, endTs - 600).touched, true);
  assert.equal(assess(open, 62.35, endTs - 600).touched, true);
});

test("a touch and a freeze are recorded only once", () => {
  const point = { at: 0, price: 62.35, source: "test" };
  const done = { ...open, touch: point, frozen: { ...point, tx: null, reason: "near-barrier" as const } };
  assert.deepEqual(assess(done, 62.0, endTs - 600), { touched: false, freeze: null });
});

test("close to expiry the house pulls its liquidity even with no touch", () => {
  assert.deepEqual(assess(open, 66, endTs - CLOSE_BEFORE_END_SECS), { touched: false, freeze: "closing" });
  assert.deepEqual(assess(open, 66, endTs - CLOSE_BEFORE_END_SECS - 1), { touched: false, freeze: null });
});

test("the touch memo names the market, price, level, time and source, and fits a transaction", () => {
  const memo = touchMemo(
    { market: "ANsgcXxhxNM2YD7BZuJrUPVJTqmG2ucRNVQAPtXFg1y8", level },
    { at: Date.UTC(2026, 11, 5, 16, 30), price: 62.35, source: "replay: Binance SOLUSDT 1m candles, 2026-12-03T12:10:00.000Z" },
  );
  for (const part of ["market=ANsgcXxhxNM2YD7BZuJrUPVJTqmG2ucRNVQAPtXFg1y8", "price=62.35", "level=62.52", "at=2026-12-05T16:30:00.000Z", "source=replay"]) {
    assert.ok(memo.includes(part), part);
  }
  assert.ok(Buffer.byteLength(memo) < 400, `${Buffer.byteLength(memo)} bytes`);
});

test("a slow tick cannot step over the wick in a replay", () => {
  const path = { candles: [10, 9, 8, 3, 8, 9].map((low, i) => [i, low + 1, low + 2, low, low + 1]) } as any;
  // Six candles over 600 ms: 100 ms each.
  assert.equal(replayLowBetween(path, 0, 600, 0, 250).price, 8);
  assert.equal(replayLowBetween(path, 0, 600, 250, 450).price, 3); // the check jumped from candle 2 to 4
  assert.equal(replayLowBetween(path, 0, 600, 450, 5_000).price, 8); // past the end it stays on the last candles
});

test("the 3 December replay touches a 10x long's liquidation at 62.35, at 12:10 UTC", () => {
  const path = loadReplay("sol-2026-12-03");
  const low = replayLowBetween(path, 0, 1_000, 0, 1_000);
  assert.equal(low.price, 62.35);
  assert.equal(new Date(low.originalTime).toISOString(), "2026-12-03T12:10:00.000Z");
  const liquidation = +(path.open * (1 - 0.077)).toFixed(4);
  assert.equal(assess({ level: liquidation, endTs }, low.price, 0).touched, true);
});
