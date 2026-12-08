// Render's free plan keeps no disk, so a restart or a deploy starts with an empty data/covers.json. When a cover
// opens, the house publishes its terms on chain in a memo. On start, the server reads its recent memos back: the
// covers' terms and the touches it already published. The keeper then carries on, and reads from the market
// itself whether it was already resolved.
import type { Connection, PublicKey } from "@solana/web3.js";
import { explorerTx } from "./config.js";
import type { CoverRecord, CoverStore, PricePoint } from "./covers.js";

const TERMS = [
  "market",
  "trader",
  "mode",
  "replay",
  "level",
  "startPrice",
  "hours",
  "payout",
  "premium",
  "quotedProbability",
  "createdAt",
  "endTs",
  "sandbox",
  "program",
] as const;

export function coverMemo(cover: CoverRecord): string {
  const terms: Partial<CoverRecord> = {};
  for (const k of TERMS) if (cover[k] !== undefined) Object.assign(terms, { [k]: cover[k] });
  return `mecha cover ${JSON.stringify(terms)}`;
}

// getSignaturesForAddress gives each transaction's memo as "[length] text", several joined by "; ".
export function parseHouseMemos(sigs: { signature: string; memo?: string | null; err?: unknown }[]) {
  const covers: CoverRecord[] = [];
  const touches = new Map<string, PricePoint & { tx: string }>();
  for (const s of sigs) {
    if (!s.memo || s.err) continue;
    const terms = /mecha cover (\{.*\})/.exec(s.memo)?.[1];
    if (terms) {
      try {
        covers.push(JSON.parse(terms) as CoverRecord);
      } catch {
        // not one of ours
      }
    }
    const t = /mecha touch market=(\w+) price=([\d.]+) level=[\d.]+ at=(\S+) source=(.*)$/.exec(s.memo);
    // The list comes newest first, so the touch left for each market is its earliest one.
    if (t) {
      const [, market = "", price = "", at = "", source = ""] = t;
      touches.set(market, { price: Number(price), at: Date.parse(at), source, tx: explorerTx(s.signature) });
    }
  }
  return { covers, touches };
}

export async function recoverCovers(connection: Connection, house: PublicKey, store: CoverStore, sinceMs: number) {
  const sigs = await connection.getSignaturesForAddress(house, { limit: 1000 });
  const { covers, touches } = parseHouseMemos(sigs);
  let recovered = 0;
  for (const cover of covers) {
    if (store.get(cover.market) || cover.createdAt < sinceMs) continue;
    const touch = touches.get(cover.market);
    if (touch) cover.touch = touch;
    store.put(cover);
    recovered++;
  }
  return recovered;
}
