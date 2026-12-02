// Historical touch frequency: how often a price fell by at least `drop` from the open of a window
// within the next `hours` hours, over every hourly start in the sample (windows overlap).
export interface Candle {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

const BINANCE = "https://api.binance.com/api/v3/klines";

export async function fetchHourlyCandles(symbol: string, days: number): Promise<Candle[]> {
  const out: Candle[] = [];
  let start = Date.now() - days * 24 * 3_600_000;
  while (start < Date.now()) {
    const url = `${BINANCE}?symbol=${symbol}&interval=1h&limit=1000&startTime=${start}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Binance ${res.status}: ${await res.text()}`);
    const rows = (await res.json()) as unknown[][];
    if (rows.length === 0) break;
    for (const r of rows) {
      out.push({ openTime: Number(r[0]), open: +r[1]!, high: +r[2]!, low: +r[3]!, close: +r[4]! });
    }
    start = Number(rows[rows.length - 1]![0]) + 3_600_000;
  }
  return out;
}

export function touchFrequency(candles: Candle[], drop: number, hours: number): { hits: number; windows: number } {
  let hits = 0;
  let windows = 0;
  for (let i = 0; i + hours <= candles.length; i++) {
    const open = candles[i]!.open;
    let low = Infinity;
    for (let j = i; j < i + hours; j++) low = Math.min(low, candles[j]!.low);
    windows++;
    if (low <= open * (1 - drop)) hits++;
  }
  return { hits, windows };
}

// Annualised realised volatility of hourly log returns over the last `hours` candles.
export function realisedVol(candles: Candle[], hours: number): number {
  const slice = candles.slice(-hours - 1);
  const rets: number[] = [];
  for (let i = 1; i < slice.length; i++) rets.push(Math.log(slice[i]!.close / slice[i - 1]!.close));
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
  return Math.sqrt(variance * 24 * 365);
}
