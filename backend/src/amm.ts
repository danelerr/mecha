// Executable quotes on a pm-AMM binary market, computed with the SDK's own curve math.
// The fee-unaware estimateSwapOutput is wrapped with the 2% fee taken off the USDC input.
import { capitalPhi, estimateSwapOutput, phi, phiInv } from "@pm-amm/sdk/math";

export const SWAP_FEE = 0.02;

export interface PoolState {
  reserveYes: number;
  reserveNo: number;
  lEff: number;
}

// Reserves of a fresh pool funded with `deposit` USDC at YES price `price`.
// With u = phiInv(price): x = L(φ(u) − u(1 − Φ(u))) YES and y = L(u·Φ(u) + φ(u)) NO. The deposit mints
// `deposit` YES/NO pairs, so the larger reserve caps L. Checked against a devnet market seeded at 1% with
// 200 mUSDC: on-chain lEff at start was 85.9 USDC, and 200 / x-per-L(1%) = 85.86.
export function seededPool(deposit: number, price: number): PoolState {
  const u = phiInv(price);
  const yesPerL = phi(u) - u * (1 - capitalPhi(u));
  const noPerL = u * capitalPhi(u) + phi(u);
  const lEff = deposit / Math.max(yesPerL, noPerL);
  return { reserveYes: lEff * yesPerL, reserveNo: lEff * noPerL, lEff };
}

export function yesForUsdc(pool: PoolState, usdcIn: number): number {
  return estimateSwapOutput(pool.reserveYes, pool.reserveNo, pool.lEff, usdcIn * (1 - SWAP_FEE), "yes").output;
}

// USDC needed to receive `yesWanted` YES tokens (each pays 1 USDC if YES wins), by bisection.
export function usdcForYes(pool: PoolState, yesWanted: number): number {
  let lo = 0;
  let hi = yesWanted;
  if (yesForUsdc(pool, hi) < yesWanted) return Number.POSITIVE_INFINITY;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (yesForUsdc(pool, mid) >= yesWanted) hi = mid;
    else lo = mid;
  }
  return hi;
}

export interface Quote {
  payout: number;
  premium: number;
  effectivePrice: number;
  markup: number; // effectivePrice / pool price before the trade
}

export function quoteCover(pool: PoolState, payout: number, poolPrice: number): Quote {
  const premium = usdcForYes(pool, payout);
  const effectivePrice = premium / payout;
  return { payout, premium, effectivePrice, markup: effectivePrice / poolPrice };
}

// pm-AMM refuses to seed a market below 1% (initialize_market fails under 100 bps, checked by
// simulation on devnet). To quote a rarer event the house seeds at 1% and then buys NO down to the
// quoted price; those NO tokens are the house's side of the cover.
export const MIN_SEED_PRICE = 0.01;

export function yesPriceAfterNoBuy(pool: PoolState, usdcIn: number): number {
  return estimateSwapOutput(pool.reserveYes, pool.reserveNo, pool.lEff, usdcIn * (1 - SWAP_FEE), "no").priceAfter;
}

export function usdcForNoToPrice(pool: PoolState, target: number): number {
  let hi = 1;
  while (yesPriceAfterNoBuy(pool, hi) > target) {
    hi *= 2;
    if (hi > 1e9) throw new Error(`cannot reach price ${target}`);
  }
  let lo = 0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (yesPriceAfterNoBuy(pool, mid) > target) lo = mid;
    else hi = mid;
  }
  return hi;
}
