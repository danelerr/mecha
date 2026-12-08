import assert from "node:assert/strict";
import { test } from "node:test";
import type { CoverRecord } from "../src/covers.js";
import { touchMemo } from "../src/keeper.js";
import { coverMemo, parseHouseMemos } from "../src/recover.js";

const cover: CoverRecord = {
  market: "6ucQmZZLV1ZE4BWYPMzT3EAka8Uoxomi8Pwq1RJEYkPY",
  trader: "FLaVrJD8pxcdgdbuEPVz3outsGfE51AqpLe6zMmroAK",
  mode: "replay",
  replay: "sol-2026-12-03",
  level: 62.52,
  startPrice: 67.74,
  hours: 8,
  payout: 20,
  premium: 0.282377,
  quotedProbability: 0.009768079515594653,
  createdAt: 1796707046609,
  endTs: 1796707456,
  buyTx: "not part of the terms",
};

test("a cover comes back from its memo and the touch the house published, as the RPC returns them", () => {
  const touch = { at: 1796707290305, price: 62.35, source: "replay: Binance SOLUSDT 1m candles, 2026-12-03T12:10:00.000Z" };
  const later = { ...touch, at: touch.at + 60_000, price: 62.3 };
  const memo = (text: string) => `[${text.length}] ${text}`;
  // Newest first, as getSignaturesForAddress lists them.
  const { covers, touches } = parseHouseMemos([
    { signature: "later", memo: memo(touchMemo(cover, later)) },
    { signature: "touch", memo: memo(touchMemo(cover, touch)) },
    { signature: "failed", memo: memo(coverMemo({ ...cover, market: "x" })), err: { InstructionError: [0, "Custom"] } },
    { signature: "other", memo: null },
    { signature: "open", memo: memo(coverMemo(cover)) },
  ]);
  const { buyTx: _notInTheMemo, ...terms } = cover;
  assert.deepEqual(covers, [terms]);
  assert.deepEqual(touches.get(cover.market), { ...touch, tx: "https://explorer.solana.com/tx/touch?cluster=devnet" });
  assert.ok(coverMemo(cover).length < 500, "fits in one memo");
});
