// Read-only access to Phoenix perps positions through its public API. No keys, no writes.
import { PHOENIX_API } from "./config.js";

interface UiNumber {
  ui: string;
}

export interface PhoenixPosition {
  symbol: string;
  side: "long" | "short";
  sizeBase: number;
  entryPrice: number;
  liquidationPrice: number;
  positionValue: number;
}

export interface PhoenixAccount {
  authority: string;
  riskState: string;
  riskTier: string;
  collateral: number;
  positions: PhoenixPosition[];
}

export async function markPrice(symbol: string): Promise<number> {
  const res = await fetch(`${PHOENIX_API}/v1/market/${symbol}/mark-price`);
  if (!res.ok) throw new Error(`Phoenix mark price ${res.status}`);
  const body = (await res.json()) as { markPrice: { price: number } };
  return body.markPrice.price;
}

export async function traderAccount(authority: string): Promise<PhoenixAccount> {
  const res = await fetch(`${PHOENIX_API}/v1/trader/state/${authority}`);
  if (!res.ok) throw new Error(`Phoenix trader state ${res.status}`);
  return parseTraderState(authority, await res.json());
}

// A wallet that never opened a Phoenix account comes back "uninitialized", with no subaccounts: no positions.
export function parseTraderState(authority: string, body: any): PhoenixAccount {
  const sub = body?.snapshot?.subaccounts?.[0];
  const margin = sub?.margin;
  if (!sub || !margin) return { authority, riskState: "none", riskTier: "none", collateral: 0, positions: [] };
  const raw = new Map<string, any>((sub.positions ?? []).map((p: any) => [p.symbol, p]));
  const positions: PhoenixPosition[] = [];
  for (const [symbol, m] of Object.entries<any>(margin.positions ?? {})) {
    const p = raw.get(symbol);
    if (!p) continue;
    const value = Number((m.positionValue as UiNumber).ui);
    positions.push({
      symbol,
      side: value >= 0 ? "long" : "short",
      sizeBase: Math.abs(Number(p.basePositionLots)),
      entryPrice: Number(p.entryPriceUsd),
      liquidationPrice: Number((m.liquidationPrice as UiNumber).ui),
      positionValue: Math.abs(value),
    });
  }
  return {
    authority,
    riskState: margin.riskState,
    riskTier: margin.riskTier,
    collateral: Number((margin.effectiveCollateral as UiNumber).ui),
    positions,
  };
}
