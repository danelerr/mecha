// Saves a real SOL price path (Binance SOLUSDT 1-minute candles) for the replay mode.
import { writeFileSync } from "node:fs";

const [startIso, hoursArg, name] = process.argv.slice(2);
if (!startIso || !name) throw new Error("usage: save-replay <startIso> <hours> <name>");
const start = Date.parse(startIso);
const minutes = Number(hoursArg ?? 8) * 60;
const rows: number[][] = [];
for (let t = start; rows.length < minutes; ) {
  const res = await fetch(`https://api.binance.com/api/v3/klines?symbol=SOLUSDT&interval=1m&limit=1000&startTime=${t}`);
  const batch = (await res.json()) as unknown[][];
  if (batch.length === 0) break;
  for (const r of batch) if (rows.length < minutes) rows.push([Number(r[0]), +r[1]!, +r[2]!, +r[3]!, +r[4]!]);
  t = Number(batch[batch.length - 1]![0]) + 60_000;
}
const open = rows[0]![1]!;
const low = Math.min(...rows.map((r) => r[3]!));
const lowAt = rows.find((r) => r[3] === low)![0]!;
const out = {
  source: "Binance SOLUSDT 1m candles",
  sourceUrl: `https://api.binance.com/api/v3/klines?symbol=SOLUSDT&interval=1m&startTime=${start}`,
  start: new Date(start).toISOString(),
  minutes: rows.length,
  open,
  low,
  lowAt: new Date(lowAt).toISOString(),
  close: rows[rows.length - 1]![4],
  candles: rows, // [openTime, open, high, low, close]
};
writeFileSync(`data/replay-${name}.json`, JSON.stringify(out));
console.log({ ...out, candles: undefined, dropPct: +((low / open - 1) * 100).toFixed(2) });
