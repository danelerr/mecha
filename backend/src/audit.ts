// An audit of the house that anyone can run from public chain data, without Mecha's database: every pm-AMM
// market the house created, the touch memos it published, and how each market was resolved. The one thing the
// house could do against a buyer today, resolving NO after a touch, shows up here as a market with a touch memo
// and a NO resolution.
import { type Connection, PublicKey } from "@solana/web3.js";
import type { PmAmmClient } from "@pm-amm/sdk";

// The touch memo started on 5 December 2026; markets that ended earlier were resolved before it existed.
export const MEMO_SINCE = Date.UTC(2026, 11, 5, 17, 0) / 1000;

export interface MarketAudit {
  market: string;
  endTs: number;
  touch?: { price: number; signature: string; blockTime: number };
  result: "open" | "awaiting resolution" | "yes" | "no";
  verdict:
    | "open"
    | "awaiting resolution"
    | "yes, touch published"
    | "no, no touch published"
    | "yes, before the touch memo existed"
    | "yes without a published touch"
    | "NO AFTER A PUBLISHED TOUCH";
}

export interface HouseAudit {
  house: string;
  checkedAt: string;
  markets: number;
  touchesPublished: number;
  resolvedYes: number;
  resolvedNo: number;
  noAfterTouch: number;
  yesWithoutTouch: number;
  results: MarketAudit[];
}

// Every memo the house signed that records a touch, by market. getSignaturesForAddress returns each
// transaction's memo, so no transaction has to be fetched.
async function touchMemos(connection: Connection, house: PublicKey) {
  const touches = new Map<string, { price: number; signature: string; blockTime: number }>();
  let before: string | undefined;
  for (;;) {
    const page = await connection.getSignaturesForAddress(house, { before, limit: 1000 });
    for (const s of page) {
      const m = s.memo && /mecha touch market=(\w+) price=([\d.]+)/.exec(s.memo);
      if (m && !s.err && !touches.has(m[1]!)) touches.set(m[1]!, { price: Number(m[2]), signature: s.signature, blockTime: s.blockTime ?? 0 });
    }
    if (page.length < 1000) break;
    before = page[page.length - 1]!.signature;
  }
  return touches;
}

export async function auditHouse(client: PmAmmClient, connection: Connection, house: PublicKey): Promise<HouseAudit> {
  // The market account starts with its creator, right after Anchor's 8-byte discriminator.
  const markets = await (client.program.account as any).market.all([{ memcmp: { offset: 8, bytes: house.toBase58() } }]);
  const touches = await touchMemos(connection, house);
  const now = Date.now() / 1000;
  const results: MarketAudit[] = markets.map(({ publicKey, account }: any) => {
    const market = publicKey.toBase58();
    const endTs = Number(account.endTs.toString());
    const touch = touches.get(market);
    const result: MarketAudit["result"] = account.resolved
      ? account.winningSide === 1
        ? "yes"
        : "no"
      : now < endTs
        ? "open"
        : "awaiting resolution";
    const verdict: MarketAudit["verdict"] =
      result === "open" || result === "awaiting resolution"
        ? result
        : result === "no"
          ? touch
            ? "NO AFTER A PUBLISHED TOUCH"
            : "no, no touch published"
          : touch
            ? "yes, touch published"
            : endTs < MEMO_SINCE
              ? "yes, before the touch memo existed"
              : "yes without a published touch";
    return { market, endTs, touch, result, verdict };
  });
  results.sort((a, b) => b.endTs - a.endTs);
  return {
    house: house.toBase58(),
    checkedAt: new Date().toISOString(),
    markets: results.length,
    touchesPublished: results.filter((r) => r.touch).length,
    resolvedYes: results.filter((r) => r.result === "yes").length,
    resolvedNo: results.filter((r) => r.result === "no").length,
    noAfterTouch: results.filter((r) => r.verdict === "NO AFTER A PUBLISHED TOUCH").length,
    yesWithoutTouch: results.filter((r) => r.verdict === "yes without a published touch").length,
    results,
  };
}
