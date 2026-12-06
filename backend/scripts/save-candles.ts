// Saves a year and a bit of SOLUSDT hourly candles to data/solusdt-1h.json, as [openTime, open, high, low, close].
// The API prices from it when no Binance host answers, so the 3 December replay keeps its price anywhere.
import { writeFileSync } from "node:fs";
import { fetchHourlyCandles, SOL_SNAPSHOT } from "../src/history.js";

const candles = await fetchHourlyCandles("SOLUSDT", 380);
writeFileSync(SOL_SNAPSHOT, JSON.stringify(candles.map((c) => [c.openTime, c.open, c.high, c.low, c.close])));
const first = new Date(candles[0]!.openTime).toISOString();
const last = new Date(candles[candles.length - 1]!.openTime).toISOString();
console.log(`${candles.length} candles, ${first} to ${last}, saved to ${SOL_SNAPSHOT}`);
