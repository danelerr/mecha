# Mecha

A cover for a perp position's liquidation price, bought by the hour from an Android phone. If the price
touches your liquidation level while the cover is open, it pays, even if the price recovers before the cover
ends.

Built for the Solana Perps and Prediction Markets hackathon (December 2026). **Everything runs on devnet with
test tokens.** Phoenix is only read, never traded.

<p>
  <img src="docs/screens/1-welcome.png" width="250" alt="Welcome screen: liquidated while you sleep">
  <img src="docs/screens/2-cover.png" width="250" alt="Cover screen: the position and the 3 December chart">
  <img src="docs/screens/4-covers.png" width="250" alt="My covers: a cover that touched the level and paid out">
</p>

## The problem

A 10x long on SOL is liquidated by a 7.7% drop. On 3 December 2026, starting at 07:00 UTC, SOL fell from
67.74 to 62.35 (−7.96%) by 12:10 UTC and was back at 66.24 by 15:00 UTC. Anyone holding that long without
watching the screen was liquidated, and the recovery came too late.

It is not a one-off. Over the last year of SOLUSDT hourly candles (Binance, 4 December 2025 to 4 December 2026),
SOL fell 7.7% inside a back-to-back 8-hour block 7 times out of 1,095, and all 7 times it closed the block back
above that level. Run `npx tsx scripts/pitch-stats.ts` in `backend/` to reproduce it.

The tools traders have today don't cover that case:
- **A stop-loss** closes the position, and can fill below the liquidation price in a fast move.
- **An exchange's option-based protection** settles on the price at expiry (for
  [Bybit's Perp Protect](https://www.bybit.com/en/help-center/article/Perp-Protect), the average index over the
  30 minutes before it). If the price recovers before expiry, as it did on 3 December, it pays nothing, even
  when the position was liquidated on the way down; Bybit's own Example 2 walks through that case.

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
                                                            pulls its liquidity (stops selling),
                                                            and 25 s before expiry it does too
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

## The app

<p>
  <img src="docs/screens/3-chart.png" width="250" alt="Dark theme: the position and the chart's notes, where Mecha pays and where the price came back to">
  <img src="docs/screens/5-pay.png" width="250" alt="Steps 2 and 3: the payout and what you pay">
</p>

- **One order ticket.** The position (the 3 December replay, or a Phoenix account by address), the payout
  (10, 20 or 50 mUSDC) and the cover window, as short sections with segmented controls, then "you pay / you
  get" and one button. How the price is set is one tap away.
- **A chart drawn on the GPU** with Skia that tells the story by itself: the replay draws the fall, flashes as
  it crosses the liquidation line, marks "Mecha pays 20 mUSDC here" at the touch and "Back to 66.24, the long
  was liquidated anyway" where the price recovered. Pinch to zoom keeps the candle under your fingers in place;
  drag to pan while zoomed; double tap to zoom 2x and back; hold for a crosshair with the candle's time and price.
- **My covers.** Each cover says in one sentence what happened and what comes next ("If SOL touches 62.52
  before 23:33, you get 20 mUSDC"), with its state, a sparkline with the level and the touch, a time bar, where
  the touch price came from, and the Claim button.
- **Glass, light or dark.** The header blurs what scrolls under it (expo-blur), the cards are painted with
  Skia, and a sun and moon toggle switches to a night palette (it follows the system until you pick). Colors
  meet 4.5:1 where the text actually sits, including the chart's notes over the red wash.
- A three-screen welcome explains the idea before the first cover.

## Pricing

The price comes from data, not a model's assumptions (`backend/src/pricing.ts`):
1. **Frequency:** how often SOL's low fell at least the distance to liquidation within the window. Every hourly
   start of the last 365 days counts. For −7.7% in 8 h, it was 62 of 8,753 windows (0.71%) over the year to
   4 December 2026.
2. **Current volatility:** the distance is scaled by recent (7-day) volatility against the year's. After the
   3 December wick that factor was 1.18, which raised the 8-hour probability to 1.5%.
3. **Floor and margin:** a 1.5× margin and a 0.25% floor are added on top.

A replay is priced as of the moment its position opened: the 3 December replay uses the year before 07:00 UTC
that day, when the volatility factor was 1.01. It shows what a trader would have paid that morning, about
0.27 mUSDC for 20 mUSDC of cover, and the demo's price does not move with today's market. Live covers use the
year up to now.

What the trader pays is the **executable** premium on the pool's curve, which the app shows. With pool
liquidity of 10× the payout, it was about 1.4× the quoted probability in our tests.

A log-normal model with SOL's at-the-money implied volatility puts an 8-hour −7.7% touch near zero, so it
can't price this. The risk is in the jumps.

## What we measured

| Finding | Detail |
|---|---|
| pm-AMM refuses seeds under 1% | `initialize_market` fails under 100 bps (checked by simulation, `scripts/probe-min-price.ts`). The house seeds at 1% and buys NO down to the quote |
| Depth per deposit | A deposit D seeded at 1% gives an effective liquidity of D / 2.33 (checked against an on-chain market). Pool liquidity of 10× the payout → ~1.4× markup; 50× → ~1.1× (`scripts/liquidity-table.ts`) |
| Reserves lag the liquidity | pm-AMM's liquidity shrinks with √(time to expiry), but the stored reserves are those of the last accrual; the next swap rescales them first. Quoting from the stored reserves overstated what a premium buys, and buys failed with `SlippageExceeded` by about 0.1%. The API now rescales them and quotes the pool as it will be a minute later, to leave time to approve: model 20.30 YES, chain 20.29 (`scripts/probe-slippage.ts`) |
| A quick approval failed | The wallet sends the transaction, and RPC `sendTransaction` simulates it at "finalized" unless told otherwise. A buy built on a "confirmed" blockhash and approved within ~15 seconds failed in fakewallet with "Blockhash not found". The API now uses a finalized blockhash, which still leaves about 45 seconds to approve; the buy above was approved within two seconds |
| A replay tick can step over the wick | In a replay a minute lasts under a second, so sampling the price at each check recorded the touch at 62.50 instead of 62.35. The keeper now takes the lowest candle played since its previous check |
| The house's result | In a test where the price touched, the house lost the payout minus the premium, plus about 0.2 mUSDC in fees |

## Evidence (devnet)

**It touches, and it pays.** The full cycle, driven from the app on an Android emulator with Solana Mobile's
fakewallet, replaying the 3 December wick (4 December 2026):
- [Buy](https://explorer.solana.com/tx/5heEuaMRLhukXiz6ffuxKx2ZUxksFknyhSpDJFSdps5Kk3HUkcxetiyQXwrGBakU7VScUhkpNx1jkgv4k58Mw6tv?cluster=devnet)
  of 20 mUSDC of cover for 0.66 mUSDC.
- [House stops selling](https://explorer.solana.com/tx/62pTAh1NCgE4EXNo1a4TvAoyMC1R4gAfGiAMzc7PX5JKXgtEF9cWmVZRwrguAnpLpge2t3FgwET2rG85jfKgcU7w?cluster=devnet)
  at 63.36, 1.3% above the level.
- **Touch** recorded at 62.35, from the 12:10 UTC candle of the replay.
- [Resolution YES](https://explorer.solana.com/tx/nKygbSNdhnba8wTiXU6i66nd2GKJqmDeojnUGHQPKn9Nzr22H4XDaF6iw5Kda1j59WxDQiP945uvLLRuxJNGchB?cluster=devnet).
- [Claim](https://explorer.solana.com/tx/eCK3QcqE9jD45jcuaTWrjZ8L5fThpekmeNtqyMXSeUVUU9TGzeKnCkgKkuhonspMQp7sofA7Hu8RAevjXUdFPKH?cluster=devnet)
  signed in the wallet from the app: 20.22 mUSDC received.

**It doesn't touch, and the house keeps the premium.** A live cover for one hour, its level 15% under the SOL
mark from Phoenix (4 December 2026):
- [Buy](https://explorer.solana.com/tx/2s4aSmEossLHMowzLCwLugqNDKLsp8aydpqaxxrfgeaEycaSuQVNohMAQq4AjnyjYDPsS5webNE9y4eLdUBrZqKY?cluster=devnet)
  of 20 mUSDC of cover under 54.97 for 0.07 mUSDC. The lowest mark in the hour was 64.07.
- [Resolution NO](https://explorer.solana.com/tx/34jgB5BWFTtc4kRqB4fVe2mypRKbiBzescSGSptTSFGVPRLcBQni8Mh3QuKArnnQY4smk7xna4ks1EMqLXwkQASK?cluster=devnet)
  after expiry, and the [house redeems its side](https://explorer.solana.com/tx/2x6zpZozZWitvZFkstdraYKafVHCgcM7eQB7SA3efLKZonSdUda7ki8HdfUveFByojrtFYCmU4W4svbRhbyhfotD?cluster=devnet).

Every run, including the first full cycle on 3 December and the scripted ones, is in
[`docs/EVIDENCE.md`](docs/EVIDENCE.md). The gate checks are in [`docs/GATE-2026-12-03.md`](docs/GATE-2026-12-03.md).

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

Scripts in `backend/scripts/`, run with `npx tsx`, devnet keypairs only:
- `e2e-replay.ts`: buys a replay cover with a test keypair (`MECHA_TRADER_KEYPAIR`), waits for the touch and
  the resolution, and claims.
- `e2e-live-no-touch.ts`: buys a live cover 15% under the SOL mark for an hour and waits for the NO resolution.
- `pitch-stats.ts`: the figures in "The problem".
- `balances.ts [address …]`: devnet SOL and mUSDC.
- `gate.ts`, `probe-slippage.ts`, `probe-min-price.ts`, `liquidity-table.ts`: the measurements in "What we
  measured" and `docs/GATE-2026-12-03.md`. `save-replay.ts` recorded `data/replay-sol-2026-12-03.json`;
  `fund-devnet.ts` funds the devnet house.

**App** (Expo, Android only, since Mobile Wallet Adapter has no iOS support):
1. Make a development build: `npx expo run:android`. For one APK that runs on both a phone and the x86_64
   emulator: `cd android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a,x86_64`. On Windows,
   see [`app/BUILDING-WINDOWS.md`](app/BUILDING-WINDOWS.md).
2. Start Metro (`npx expo start --dev-client`) and connect the phone to Metro and the API:
   `adb reverse tcp:8081 tcp:8081` and `adb reverse tcp:8787 tcp:8787`.
3. Install an MWA wallet set to devnet (Solflare, or `npx solana-mobile device install fakewallet`).
4. In the app, tap "Need test tokens? Get them free".

## What was built when

The idea, the market research and a throwaway pm-AMM spike were done before the hackathon (24 November 2026).
They are not in this repo. This repo was started on 2 December 2026, and all code here was written during
the hackathon.

## License

MIT. The app started from Solana Mobile's `expo-kit-wallet` template (Apache-2.0). `.claude/skills/` holds
four agent skills from [solana-mobile/solana-mobile-skills](https://github.com/solana-mobile/solana-mobile-skills)
(Apache-2.0).
