import { useQuery } from '@tanstack/react-query'

// Client for the Mecha API (backend/). Over USB, `adb reverse tcp:8787 tcp:8787` makes it reachable as localhost.
const MECHA_API = process.env.EXPO_PUBLIC_MECHA_API ?? 'http://127.0.0.1:8787'

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(MECHA_API + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json()
  if (!res.ok) {
    throw new Error(json?.error ?? `Mecha API ${res.status}`)
  }
  return json as T
}

export interface PhoenixPosition {
  symbol: string
  side: 'long' | 'short'
  sizeBase: number
  entryPrice: number
  liquidationPrice: number
  positionValue: number
}

export interface PhoenixAccount {
  mark: number
  authority: string
  riskState: string
  riskTier: string
  collateral: number
  positions: PhoenixPosition[]
}

export interface Quote {
  baseProbability: number
  volRatio: number
  fairProbability: number
  quotedProbability: number
  hours: number
  payout: number
  premium: number
  effectivePrice: number
}

export interface PricePoint {
  at: number
  price: number
  source: string
}

export interface Cover {
  market: string
  trader: string
  mode: 'live' | 'replay'
  replay?: string
  level: number
  startPrice: number
  hours: number
  payout: number
  premium: number
  quotedProbability: number
  createdAt: number
  endTs: number
  buyTx?: string
  frozen?: PricePoint & { tx: string | null; reason: 'near-barrier' | 'closing' }
  touch?: PricePoint & { tx?: string } // tx: the memo that published the touch on chain
  lowest?: PricePoint
  resolved?: { side: 'yes' | 'no'; tx?: string; at: number }
  traderYes: number
  playEndsAt?: number
}

export interface Candle {
  t: number
  o: number
  h: number
  l: number
  c: number
}

export interface Chart {
  mode: 'replay' | 'live'
  source: string
  minutesPerCandle: number
  candles: Candle[]
}

export const mechaApi = {
  phoenix: (authority: string) => call<PhoenixAccount>(`/phoenix?authority=${encodeURIComponent(authority)}`),
  quote: (distance: number, hours: number, payout: number, mode: 'replay' | 'live') =>
    call<Quote>(`/quote?distance=${distance}&hours=${hours}&payout=${payout}&mode=${mode}`),
  chart: (mode: 'replay' | 'live') => call<Chart>(`/chart?mode=${mode}`),
  openCover: (body: {
    trader: string
    distance: number
    level?: number
    hours: number
    payout: number
    mode: 'live' | 'replay'
  }) =>
    call<{ cover: Cover; transaction: string; fairProbability: number }>('/cover', body),
  cover: (market: string) => call<Cover>(`/cover?market=${market}`),
  reportBuy: (market: string, signature?: string) => call<Cover>('/cover/bought', { market, signature }),
  covers: (trader: string) => call<Cover[]>(`/covers?trader=${encodeURIComponent(trader)}`),
  claim: (market: string, trader: string) => call<{ transaction: string }>('/claim', { market, trader }),
  faucet: (wallet: string) => call<{ solTx: string | null }>('/faucet', { wallet }),
}

export const explorerTx = (signature: string) => `https://explorer.solana.com/tx/${signature}?cluster=devnet`

// A wallet can send a transaction and still close without answering, and a signature it returns can still be
// dropped before it reaches a block. Either way, the chain decides: check it for a few seconds.
export async function landed(check: () => Promise<boolean>, tries = 8) {
  for (let i = 0; i < tries; i++) {
    if (await check().catch(() => false)) return true
    await new Promise((r) => setTimeout(r, 2_000))
  }
  return false
}

// The trader's covers, refreshed every few seconds while a screen shows them. Shared by both tabs.
export function useCovers(trader?: string) {
  return useQuery({
    queryKey: ['covers', trader],
    queryFn: () => mechaApi.covers(trader!),
    enabled: !!trader,
    refetchInterval: 4_000,
  })
}

export function useChart(mode: 'replay' | 'live', enabled = true) {
  return useQuery({ queryKey: ['chart', mode], queryFn: () => mechaApi.chart(mode), enabled })
}
