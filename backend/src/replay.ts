// Replay mode: a real recorded price path played back faster than real time, so a cover market on
// devnet can be resolved by a wick that actually happened. Always labelled as a replay.
import { readFileSync } from "node:fs";

export interface ReplayPath {
  name: string;
  source: string;
  sourceUrl: string;
  start: string;
  open: number;
  low: number;
  lowAt: string;
  close: number;
  candles: number[][]; // [openTime, open, high, low, close]
}

const cache = new Map<string, ReplayPath>();

export function loadReplay(name: string): ReplayPath {
  if (!/^[a-z0-9-]+$/.test(name)) throw Object.assign(new Error("bad replay name"), { status: 400 });
  let path = cache.get(name);
  if (!path) {
    path = { name, ...JSON.parse(readFileSync(`data/replay-${name}.json`, "utf8")) } as ReplayPath;
    cache.set(name, path);
  }
  return path;
}

// The lowest recorded candle played since the keeper's previous check. A recorded minute plays in under a
// second, so sampling only the candle at "now" could step over the wick.
export function replayLowBetween(path: ReplayPath, startedAt: number, playMs: number, from: number, to: number) {
  const n = path.candles.length;
  const index = (t: number) => Math.min(Math.max(Math.floor(((t - startedAt) / playMs) * n), 0), n - 1);
  let best = path.candles[index(to)]!;
  for (let i = index(Math.min(from, to)); i <= index(to); i++) {
    if (path.candles[i]![3]! < best[3]!) best = path.candles[i]!;
  }
  return { price: best[3]!, originalTime: best[0]! };
}
