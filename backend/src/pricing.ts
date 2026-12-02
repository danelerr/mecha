// Price of a touch cover: P(the price falls `distance` within `hours`), from a year of hourly candles,
// adjusted for the current volatility regime, with a floor and a load. This is an estimate to quote
// from, not a validated price: the sample has few events and they cluster.
import { type Candle, realisedVol, touchFrequency } from "./history.js";

export interface PriceInputs {
  distance: number; // fraction below the current mark, e.g. 0.077
  hours: number;
}

export interface PriceEstimate {
  baseProbability: number; // unconditional frequency over the sample
  volRatio: number; // recent realised vol / sample realised vol
  adjustedDistance: number;
  fairProbability: number;
  quotedProbability: number; // after floor and load: the price the market is seeded at
  sample: { hits: number; windows: number };
}

export const PRICE_FLOOR = 0.0025;
export const LOAD = 1.5;
const RECENT_HOURS = 7 * 24;

export function estimatePrice(candles: Candle[], { distance, hours }: PriceInputs): PriceEstimate {
  const base = touchFrequency(candles, distance, hours);
  const volRatio = realisedVol(candles, RECENT_HOURS) / realisedVol(candles, candles.length - 1);
  // Higher recent volatility brings the barrier closer in volatility units, and the reverse.
  const adjustedDistance = distance / Math.max(volRatio, 0.25);
  const adjusted = touchFrequency(candles, adjustedDistance, hours);
  const fairProbability = adjusted.hits / adjusted.windows;
  return {
    baseProbability: base.hits / base.windows,
    volRatio,
    adjustedDistance,
    fairProbability,
    quotedProbability: Math.min(Math.max(fairProbability * LOAD, PRICE_FLOOR), 0.5),
    sample: base,
  };
}
