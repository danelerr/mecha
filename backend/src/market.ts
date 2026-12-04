// pm-AMM market helpers for cover markets: live pool state, executable quotes, and the house's
// pre-emptive freeze. Reserves and lZero are stored as I80F48 fixed point in micro-USDC.
import type { PublicKey } from "@solana/web3.js";
import type { MarketAccount, PmAmmClient } from "@pm-amm/sdk";
import { i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk/math";
import { type PoolState, quoteCover, type Quote, usdcForNoToPrice } from "./amm.js";

const MICRO = 1e6;

// The pool as the program will see it at `nowSecs`. pm-AMM's liquidity shrinks with time,
// L_eff = lZero * sqrt(seconds to end), and the stored reserves are those of the last accrual. Every swap
// first accrues: it releases tokens so the reserves scale with L_eff and the price stays put. Using the stored
// reserves with today's L_eff instead overstates what a buy receives (by ~4% a few seconds into a 7-minute
// replay market, measured against a simulated swap on devnet).
export function poolStateAt(m: MarketAccount, nowSecs: number): PoolState {
  const end = Number(m.endTs.toString());
  const remaining = Math.max(end - nowSecs, 1);
  const sinceAccrual = Math.max(end - Number(m.lastAccrualTs.toString()), 1);
  const scale = Math.sqrt(Math.min(remaining, sinceAccrual) / sinceAccrual);
  return {
    reserveYes: (i80f48ToNumber(BigInt(m.reserveYes.toString())) / MICRO) * scale,
    reserveNo: (i80f48ToNumber(BigInt(m.reserveNo.toString())) / MICRO) * scale,
    lEff: (i80f48ToNumber(BigInt(m.lZero.toString())) * Math.sqrt(remaining)) / MICRO,
  };
}

export function poolPrice(pool: PoolState): number {
  return priceFromReserves(pool.reserveYes, pool.reserveNo, pool.lEff);
}

// What `payout` of cover costs on the pool as it will be `aheadSecs` from now. The liquidity keeps shrinking
// while the trader signs, so a buy that lands later gets less YES for the same USDC: quoting ahead leaves
// time to approve in the wallet, and a buy that lands sooner gets a little more than the payout.
export async function liveQuote(
  client: PmAmmClient,
  market: PublicKey,
  payout: number,
  aheadSecs = 0,
): Promise<Quote & { poolPrice: number }> {
  const m = await client.fetchMarket(market);
  if (!m) throw new Error(`market ${market.toBase58()} not found`);
  const pool = poolStateAt(m, Date.now() / 1000 + aheadSecs);
  const price = poolPrice(pool);
  return { ...quoteCover(pool, payout, price), poolPrice: price };
}

// The house stops selling cover by pulling all of its liquidity. This is not a lock: deposit_liquidity
// and swap only require the caller's signature, so anyone can reopen the market by adding liquidity.
export async function withdrawAll(client: PmAmmClient, market: PublicKey, owner: PublicKey): Promise<string | null> {
  const lp = await client.fetchLpPosition(market, owner);
  if (!lp) return null;
  return client.send.withdrawLiquidity(market, lp.shares);
}

// Moves a fresh market from the 1% seed floor down to the quoted price by buying NO as the house.
export async function pushDownTo(client: PmAmmClient, market: PublicKey, target: number): Promise<{ usdc: number; sig: string } | null> {
  const m = await client.fetchMarket(market);
  if (!m) throw new Error(`market ${market.toBase58()} not found`);
  const pool = poolStateAt(m, Date.now() / 1000);
  if (poolPrice(pool) <= target) return null;
  const usdc = usdcForNoToPrice(pool, target);
  const sig = await client.send.swap(market, "usdcToNo", Math.ceil(usdc * MICRO), 1);
  return { usdc, sig };
}
