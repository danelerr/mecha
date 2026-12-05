import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTraderState } from "../src/phoenix.js";

const wallet = "FLaVrJD8pxcdgdbuEPVz3outsGfE51AqpLe6zMmroAK";

test("a wallet that never opened a Phoenix account has no positions, instead of an error", () => {
  // The public API's answer for such a wallet, trimmed (5 December 2026).
  const body = { authority: wallet, snapshot: { version: 1, capabilities: { state: "uninitialized" }, subaccounts: [] } };
  assert.deepEqual(parseTraderState(wallet, body), { authority: wallet, riskState: "none", riskTier: "none", collateral: 0, positions: [] });
});

test("a SOL long is read with its side, entry and liquidation price", () => {
  const body = {
    snapshot: {
      subaccounts: [
        {
          positions: [{ symbol: "SOL", basePositionLots: "1500", entryPriceUsd: "64.10" }],
          margin: {
            riskState: "healthy",
            riskTier: "safe",
            effectiveCollateral: { ui: "100.5" },
            positions: { SOL: { positionValue: { ui: "961.5" }, liquidationPrice: { ui: "58.02" } } },
          },
        },
      ],
    },
  };
  const account = parseTraderState(wallet, body);
  assert.equal(account.collateral, 100.5);
  assert.deepEqual(account.positions, [
    { symbol: "SOL", side: "long", sizeBase: 1500, entryPrice: 64.1, liquidationPrice: 58.02, positionValue: 961.5 },
  ]);
});
