# Mecha

A cover for a perp position's liquidation price, bought by the hour from an Android phone. If the price
touches your liquidation level while the cover is open, it pays, even if the price recovers before the cover
ends.

Built for the Solana Perps and Prediction Markets hackathon (December 2026). **Everything runs on devnet with
test tokens.** Phoenix is only read, never traded.

## The problem

A 10x long on SOL is liquidated by a 7.7% drop. On 3 December 2026, starting at 07:00 UTC, SOL fell from
67.74 to 62.35 (−7.96%) by 12:10 UTC and was back at 66.24 by 15:00 UTC. Anyone holding that long without
watching the screen was liquidated, and the recovery came too late.

The tools traders have today don't cover that case:
- **A stop-loss** closes the position, and can fill below the liquidation price in a fast move.
- **An exchange's option-based protection** settles on the price at expiry. If the price recovers before
  expiry, as it did on 3 December, it pays nothing. See
  [Bybit's Perp Protect](https://www.bybit.com/en/help-center/article/Introduction-to-Perpetual-Protect).

Mecha pays on the **touch** during the window.

## How it works

```
 Android app (Expo, Mobile Wallet Adapter)                Mecha API + keeper (devnet)
 ─────────────────────────────────────────                ──────────────────────────────
 1. Read the position ── Phoenix public API (mainnet, read-only): liquidationPrice, mark
 2. Quote ─────────────────────────────────────────────►  touch probability from a year of SOL
                                                          prices, adjusted for current volatility
 3. Cover ─────────────────────────────────────────────►  house opens a pm-AMM market
                                                          "SOL ≤ level before T", seeds it at the
                                                          quote, returns the unsigned buy tx
 4. Wallet signs the buy (the trader approves in the wallet)
                                                          keeper, every second:
                                                          · price within 1.5% of the level → house
                                                            pulls its liquidity (stops selling)
                                                          · price ≤ level → records the touch and
                                                            its source
                                                          · after expiry → resolves YES or NO
 5. Claim ◄──────────────────────────────────────────────  unsigned claim tx
    Wallet signs the claim and the payout arrives in mUSDC
```

Each cover is a binary market on [pm-AMM](https://www.npmjs.com/package/@pm-amm/sdk) (program
`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`). The cover is the YES side, and the house, as liquidity
provider, holds the other side. The app never holds keys: every transaction is built by the API and approved
in the wallet.

**Replay mode.** You can't make a real liquidation happen on demand, so the demo replays a real wick: the
keeper plays the recorded 3 December path over about seven minutes (Binance SOLUSDT 1-minute candles, in
`backend/data/`). Replays are labelled as replays everywhere.

## Pricing

The price comes from data, not a model's assumptions (`backend/src/pricing.ts`):
1. **Frequency:** how often SOL's low fell at least the distance to liquidation within the window. Every hourly
   start of the last 365 days counts. For −7.7% in 8 h, it was 0.64% of windows.
2. **Current volatility:** the distance is scaled by recent (7-day) volatility against the year's. After the
   3 December wick that factor was 1.18, which raised the 8-hour probability to 1.5%.
3. **Floor and margin:** a 1.5× margin and a 0.25% floor are added on top.

What the trader pays is the **executable** premium on the pool's curve, which the app shows. With pool
liquidity of 10× the payout, it was about 1.4× the quoted probability in our tests.

A log-normal model with SOL's at-the-money implied volatility puts an 8-hour −7.7% touch near zero, so it
can't price this. The risk is in the jumps.

## What we measured

| Finding | Detail |
|---|---|
| pm-AMM refuses seeds under 1% | `initialize_market` fails under 100 bps (checked by simulation). The house seeds at 1% and buys NO down to the quote |
| Depth per deposit | A deposit D seeded at 1% gives an effective liquidity of D / 2.33 (checked against an on-chain market). Pool liquidity of 10× the payout → ~1.4× markup; 50× → ~1.1× |
| The house's result | In a test where the price touched, the house lost the payout minus the premium, plus about 0.2 mUSDC in fees |

## Evidence (devnet)

The full cycle, driven from the app on an Android emulator with Solana Mobile's fakewallet, replaying the
3 December wick:
- [Buy](https://explorer.solana.com/tx/4Y2wzyw91Hdn9YcR4eTpSGqdELZFRh5FFbGi6zYfKAYtjVckA7nbZXZvQ1upTbQkLrVJy9faXxGNBXirrrm63bX?cluster=devnet)
  of 20 mUSDC of cover for 0.59 mUSDC.
- [House stops selling](https://explorer.solana.com/tx/5jvDJAPcacUXRNywfQzNK9sTv5wUWaMQxVjuJS5xir9XRNam45WZ3vPTeRciY1fcTgxqRQDKcgC3B7pBB16VXfKA?cluster=devnet).
- **Touch** recorded at 62.35, from the 12:10 UTC candle of the replay.
- [Resolution YES](https://explorer.solana.com/tx/kTum2FjGmHq27ZFkhfu5WqQcA6K5iYiTHkckQMdbZ1k6xhnn4TrLqAYJVm6vPbdps3Ub9vUxrm3rY4UJKqDhv7x?cluster=devnet).
- [Claim](https://explorer.solana.com/tx/3NijAQCL9JueUxnn5k9Zi84QJDDC2PcMPPf75t8t5r7TXaB3gWT4SN9F2f4uakmevo3LMw5ukvPBb7H7tP688WZL?cluster=devnet)
  signed in the wallet from the app.

More results are in [`docs/GATE-2026-12-03.md`](docs/GATE-2026-12-03.md) and `backend/results/`.

## Limits

- **Pays on price, not on your account.** It pays if the reference price touches the level. Funding,
  cross-margin or another position can liquidate you without a touch, or a touch can happen without a
  liquidation.
- **The keeper is trusted.** It decides the touch from its price source. Each cover records that source, and
  pm-AMM only lets the market's creator resolve, only after expiry. A production version needs an oracle-based
  resolution and an independent keeper.
- **Stopping sales is not a lock.** On pm-AMM anyone can add liquidity to a market and trade it. Pulling the
  house's liquidity before the level stops the house from selling. Whoever reopens the market takes the risk.
  In a fast crash, the price can also cross the buffer between two checks.
- **Who provides the liquidity is unsolved.** On devnet the house funds every pool. Nobody has shown that
  real liquidity providers would sell this cover at these prices, or that traders would buy it.
- **Devnet only.** This is a parametric derivative, not insurance. Offering it with real money needs a legal
  review in each jurisdiction.

## Run it

**Backend** (Node 24):

```sh
cd backend && npm install
MECHA_HOUSE_KEYPAIR=/path/to/devnet-only-keypair.json npm run serve   # API + keeper on :8787
```

**App** (Expo, Android only, since Mobile Wallet Adapter has no iOS support):
1. Make a development build: `npx expo run:android`. On Windows, see
   [`app/BUILDING-WINDOWS.md`](app/BUILDING-WINDOWS.md).
2. Connect the API with `adb reverse tcp:8787 tcp:8787`.
3. Install an MWA wallet set to devnet (Solflare, or `npx solana-mobile device install fakewallet`).
4. In the app, tap "Get devnet test funds".

## What was built when

The idea, the market research and a throwaway pm-AMM spike were done before the hackathon (24 November 2026).
They are not in this repo. This repo was started on 2 December 2026, and all code here was written during
the hackathon.

## License

MIT. The app started from Solana Mobile's `expo-kit-wallet` template (Apache-2.0). `.claude/skills/` holds
four agent skills from [solana-mobile/solana-mobile-skills](https://github.com/solana-mobile/solana-mobile-skills)
(Apache-2.0).
