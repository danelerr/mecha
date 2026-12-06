# Mecha

Cover for a perp position's liquidation price, bought by the hour from an Android phone. If the price touches
your liquidation level while the cover is open, it pays a fixed amount, even if the price recovers before the
cover ends. *Mecha* is Spanish for a candle's wick, the move it covers.

Built for the Solana Perps and Prediction Markets hackathon (2–8 December 2026). **Devnet only, with test
tokens.** Phoenix is only read, never traded.

<p>
  <img src="docs/screens/cover-2026-12-06.png" width="250" alt="Cover screen on a Samsung S23: pay 0.28 mUSDC, get 20 if SOL touches the liquidation price of a 10x long">
  <img src="docs/screens/3-chart.png" width="250" alt="The 3 December wick: the touch at 62.35 and the recovery to 66.24">
  <img src="docs/screens/covers-2026-12-06.png" width="250" alt="My covers: an active cover with the replay clock, and one that paid out">
</p>

## At a glance

| | |
|---|---|
| What it is | An hourly touch cover on the liquidation price of a SOL long. Each cover is its own pm-AMM market |
| Who it is for | A trader holding a leveraged SOL long on Phoenix (for example from Solflare Perps) who can't watch the screen tonight |
| Try it, no wallet | [mecha-api-hlg0.onrender.com/try](https://mecha-api-hlg0.onrender.com/try): one button runs a full cover on devnet |
| Proof | [`docs/EVIDENCE.md`](docs/EVIDENCE.md), and the same runs as data in [`docs/evidence.json`](docs/evidence.json) |
| Tests | `cd backend && npm test`: 15 tests (pricing, the keeper's decisions, the replay, the Phoenix reader) |
| Built | During the hackathon, from 2 December 2026 (first commit `53e5e5e`); see [What was built when](#what-was-built-when) |
| For AI reviewers | [`AGENTS.md`](AGENTS.md): what is where, how to verify each claim, and the addresses involved |

## Claims and where they are proven

| Claim | Proof on devnet |
|---|---|
| A full cover works from a physical Android phone, signed with Solflare through Mobile Wallet Adapter | Samsung S23, 6 December: [buy](https://explorer.solana.com/tx/2wXXsdRQg9SNuUt2ngnTyDbhng15uP7E7PTBzKnXVBEQ4abKHkEVXGL2CebxPWLgkNGU9uXwyLh1AFu49b8672bJ?cluster=devnet), [claim of 20.30 mUSDC](https://explorer.solana.com/tx/24rbxcUfrKD3pbrCWZTw6yKAV47PZUkgw7CwLCWcR5aYMTFPqK8tjUNk43eCy9YqVGv2MrYD8AakpwHHiNyrrQFd?cluster=devnet) |
| The payout is locked on chain at purchase, not promised by the house | The house [pulled all its liquidity](https://explorer.solana.com/tx/2Huhq3MwnFCdEgQnk8qff59iLdVgTkYF43JjrhqAX21K5di1qN6uRv8tdH2y4a3L86mfgAMeYW6xo4fahuHAabxQ?cluster=devnet) before the touch, and the [claim](https://explorer.solana.com/tx/3kL5i3hnTTp2umK3D4XczGuhG6RjBLc97uvyUxc2U6yWvgHaBUbFvrbTzQLASzCrR2K6i7zNUjRdM2VMizTT1s6x?cluster=devnet) still paid 20.38 mUSDC |
| Each touch is published on chain before the market can be resolved | [Memo](https://explorer.solana.com/tx/4rsZfQcLZ7mAvsgMyr93sjFWNGa4wNxJa8qgskyv97TbTLmonZF5G3qbmbtTbkPRmhgURsmRN8Zd225jJv8nBa54?cluster=devnet) with price, level, time and source, 5 s after the keeper saw it |
| A judge can run a full cover without a wallet | The judges' page above; a [run on Render](docs/EVIDENCE.md#5-december-2026-the-judges-page-on-render-a-full-run-with-no-wallet) with every step linked |
| Cheating is answered by the program, on chain | The four attempts in the next table |
| The price comes from data | A year of hourly SOL candles, this week's volatility and a 1.5× margin; each step shown in the app ([Pricing](#pricing)) |

**Try to cheat it.** Four attempts sent to devnet with the client-side check turned off, so the pm-AMM program
answered each one on chain (`backend/scripts/try-to-cheat.ts`, 5 December 2026):

| Attempt | What the program did |
|---|---|
| The house resolves the market before the cover window ends | [Rejected: MarketNotExpired (6003)](https://explorer.solana.com/tx/5y5C6bg7AfPxEz8xZraxne1MdieXg6oDoR8JQM3KuHtA8k3wgArS7vs9btukkN5n1wXXDMFwqnUsiqTrxxaG7HcX?cluster=devnet) |
| A wallet that did not create the market resolves it | [Rejected: Unauthorized (6008)](https://explorer.solana.com/tx/2T35VsMGbzYxYpyGRg2i8Goo73f5cGtcFwm1WE9dsCEtXBPEDjS3DUKL4ofCejnKNqMYgrxxVdnBbLxjkQKnsp6j?cluster=devnet) |
| A trader buys cover after the house stopped selling, with the price at the level | [Rejected: InsufficientLiquidity (6004)](https://explorer.solana.com/tx/4W8Sb5SREmM27WpN1FPrmhG2dR7mWHZ7ZZxgwNoWGr42PJTuYsa3c8Pke892HCk2g3UsYXTBXPFepCo7wGdQUGm6?cluster=devnet) |
| A trader claims a payout on a cover that lost | [Paid 0 mUSDC and burned the 6.48 losing tokens](https://explorer.solana.com/tx/YRjXjnYjy3aQ8kX1auePtVSwugPoeyPb1s2hdVyHjyYEeLDcMpX7gUkLbiu7xe7zCLCAcbYAJT92E2p8WsbBPdR?cluster=devnet) |

Not even the house can resolve early, nobody else can resolve, nobody can buy once the price is at the level, and
a cover that lost pays nothing.

**The hackathon's criteria, and where to see each one:**

| Criterion | Where |
|---|---|
| A real user and problem | A trader holding a leveraged SOL long on Phoenix who can't watch the screen tonight; [The problem](#the-problem) |
| A working end-to-end demo | The judges' page above; [Evidence](#evidence-devnet) for every devnet run, including from the Android app |
| A reason it belongs on Solana | [Why Solana](#why-solana) and [Why pm-AMM](#why-pm-amm) |
| Quality of execution | The attempts above, `npm test` in `backend/`, and [What we measured](#what-we-measured) |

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

Traders describe it the same way: "Both of Solana and SUI dropped till my liquidation price and bounced back"
([BitcoinTalk, April 2025](https://bitcointalk.org/index.php?topic=5537476.0)). Synthetix shipped
["wick insurance"](https://blog.synthetix.io/wick-insurance/) for this in December 2025: on its own exchange, it
delays a liquidation for a few minutes to see whether the price comes back. That keeps the position open; it pays
nothing if the move lasts longer than the delay.

Mecha pays on the **touch** during the window: a fixed amount, locked on chain when you buy.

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
                                                            publishes it on chain (memo: price,
                                                            level, time, source)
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

## What you have to trust, and what you don't

- **The payout is locked on chain when you buy.** The cover is the YES side of a pm-AMM market, backed by the
  market's collateral, not by a promise from the house. On 5 December the house pulled all its liquidity from a
  market at 63.36, before the touch, and the trader's claim still paid 20.38 mUSDC (links under Evidence).
- **The trigger is the part you trust today.** The keeper decides the touch from its price source. It publishes
  each touch on chain the moment it sees it, in a memo transaction with the price, the level, the time and the
  source, before the market can be resolved. That fixes when and on what the decision was made; it does not prove
  the price. Production needs an oracle and an independent keeper.

### Next: the rules in our own program

Today the money's rules live in pm-AMM's program, and the touch is decided by our keeper. The next version moves
the result into a Mecha program:

1. The program creates each pm-AMM market through its own address (a PDA), so only the program can resolve it.
2. The keeper can only report a touch for an open cover, before its end, and a report can't be changed.
3. After the end, anyone can call `resolve`: the program resolves the market YES if a touch was reported in the
   window and NO otherwise. The house can no longer choose the result.
4. With an oracle's signed prices verified on chain, the program checks the reported price itself, and the keeper
   only pays the fee.

Why it is not in this build: on 5 December Pyth's price service answered "unauthorized" to requests without an
account, the free Pyth price on devnet updates about every 52 seconds and keeps no history (the demo replays
3 December), and moving every market operation behind a program did not fit in the time left with the cycle
tested end to end.

## Why Solana

A cover worth buying for one night costs cents, so the fees around it have to cost much less. On devnet the
trader's buy and claim cost 5,000 lamports each, 0.00001 SOL for the whole cover, against a premium of 0.28
mUSDC. Each step confirms in seconds, so a trader can buy cover right before closing the app. The wallet signs
on the phone through Mobile Wallet Adapter, positions are read from Phoenix, and every cover settles as a pm-AMM
outcome token.

## Why pm-AMM

Each cover is a one-off market: one level, one window, from minutes to a day. What that needs from a market:

- **A price from one deposit, at any moment.** An order book would need someone quoting every cover's market for
  its whole life. pm-AMM prices from the house's single deposit.
- **A payout fixed when you buy.** A parimutuel pool sets the payout from the pool sizes at the close, so the
  trader would not know what a touch pays. A pm-AMM YES token pays 1 mUSDC if YES wins.
- **Made for outcome tokens that expire.** A constant-product AMM is made for assets with no end date, and LMSR
  keeps the same depth to the last second. pm-AMM's liquidity shrinks with the square root of the time left (we
  measured it, see [What we measured](#what-we-measured)), so by design the pool risks less as expiry nears, when
  one tick can decide the market.
- **The rules on chain.** Resolution only after the end and only by the creator, and a payout backed by the
  market's collateral: the attempts in [Claims and where they are proven](#claims-and-where-they-are-proven) show
  both.

What it costs us, also measured: pm-AMM won't seed under 1%, so the house buys NO down to the quote; the stored
reserves lag the liquidity until the next accrual, so the API models them; and pulling liquidity is not a lock.

## The app

- **One screen to cover.** The offer comes first: what you pay now, what you get if SOL touches your
  liquidation price, and one button. The position is the 3 December replay or your Phoenix position, read from
  the wallet you connected (it is the wallet you trade with on Phoenix), or from any address you paste. Pick the
  payout (10, 20 or 50 mUSDC) and, for a live cover, the window. How the price is set opens in place, step by
  step: how often it happened, this week's volatility, the estimated chance, the price with Mecha's margin, and
  what you pay on the pool.
- **A chart drawn on the GPU** with Skia that tells the story by itself: the replay draws the fall, flashes as
  it crosses the liquidation line, marks "Mecha pays 20 mUSDC here" at the touch and "Back to 66.24, the long
  was liquidated anyway" where the price recovered. Pinch to zoom keeps the candle under your fingers in place;
  drag to pan while zoomed; double tap to zoom 2x and back; hold for a crosshair with the candle's time and price.
- **My covers.** Each cover says in one sentence what happened and what comes next ("If SOL touches 62.52
  before 23:33, you get 20 mUSDC"), with its state, a sparkline with the level and the touch, a time bar, where
  the touch price came from, the Claim button, and links to the buy, the touch memo and the settlement.
- **Glass, light or dark.** The header blurs what scrolls under it (expo-blur), the cards are painted with
  Skia, and a sun and moon toggle switches to a night palette (it follows the system until you pick). Colors
  meet 4.5:1 where the text actually sits, including the chart's notes over the red wash.
- A three-screen welcome explains the idea before the first cover.

## Pricing

The price comes from data, not a model's assumptions (`backend/src/pricing.ts`):
1. **Frequency:** how often SOL's low fell at least the distance to liquidation within the window. Every hourly
   start of the last 365 days counts. For −7.7% in 8 h, it was 62 of 8,753 windows (0.71%) over the year to
   4 December 2026.
2. **Current volatility:** the distance is scaled by recent (7-day) volatility against the year's. On
   4 December, after the wick, that factor was 1.18, which raised the 8-hour probability to 1.5%.
3. **Floor and margin:** a 1.5× margin and a 0.25% floor are added on top.

A replay is priced as of the moment its position opened: the 3 December replay uses the year before 07:00 UTC
that day. It touched −7.7% in 0.64% of 8-hour windows, the volatility factor was 1.01, so the estimated chance
is 0.65% and 0.98% with the margin. On the pool's curve, with its 2% fee, that is 0.2745 mUSDC for 20 mUSDC of
cover (1.37%), shown as 0.28. The demo's price does not move with today's market. Live covers use the year up to
now.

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

**It touches, and it pays.** The full cycle on the 3 December replay, at the demo's price, with the touch
published on chain (5 December 2026, test keypair through the API):
- [Buy](https://explorer.solana.com/tx/ibndL72eDYzz1UpJu4eTFZBYzkY4zLDV9vHktmWT6iqbMPW3bKr6T5KB29mGgQwnUSLXbFWBjW44W73JkKY1Ai7?cluster=devnet)
  of 20 mUSDC of cover for 0.28 mUSDC.
- [House stops selling](https://explorer.solana.com/tx/2Huhq3MwnFCdEgQnk8qff59iLdVgTkYF43JjrhqAX21K5di1qN6uRv8tdH2y4a3L86mfgAMeYW6xo4fahuHAabxQ?cluster=devnet)
  at 63.36, 1.3% above the level.
- [Touch, on chain](https://explorer.solana.com/tx/4rsZfQcLZ7mAvsgMyr93sjFWNGa4wNxJa8qgskyv97TbTLmonZF5G3qbmbtTbkPRmhgURsmRN8Zd225jJv8nBa54?cluster=devnet):
  a memo with the price (62.35, the 12:10 UTC candle of the replay), the level, the time and the source, 5
  seconds after the keeper saw it.
- [Resolution YES](https://explorer.solana.com/tx/4gUsvHpDJgHY6PQ6ecXeuRZujhf7mn1pSsfjJfAwYH1kCSPEWbt7k5vrTvgLiD5mTbDx72mNy6Hcqz1266hTnGiw?cluster=devnet).
- [Claim](https://explorer.solana.com/tx/3kL5i3hnTTp2umK3D4XczGuhG6RjBLc97uvyUxc2U6yWvgHaBUbFvrbTzQLASzCrR2K6i7zNUjRdM2VMizTT1s6x?cluster=devnet):
  20.38 mUSDC received.

**From the app on a physical phone, signed with Solflare** (Samsung S23, Mobile Wallet Adapter, 6 December 2026):
[buy](https://explorer.solana.com/tx/2wXXsdRQg9SNuUt2ngnTyDbhng15uP7E7PTBzKnXVBEQ4abKHkEVXGL2CebxPWLgkNGU9uXwyLh1AFu49b8672bJ?cluster=devnet)
for 0.27 mUSDC, [touch on chain](https://explorer.solana.com/tx/2oTMC71kuRSruQ6seYq2vof1GipnPPYrqD32RPqp7eeP41jbiXq7vXDq5ZvZ2UonXnUcvPEHvjo3LwG9PKPDWUS9?cluster=devnet)
at 62.35, [resolution YES](https://explorer.solana.com/tx/3qZ7f7GwC431RHApptqC65YNsie2eJ8TmnHHYB2S3cgUysKvCw1j3hhsfUncsnCvifRvP8qC3ZNwZjCsH7fk8P9K?cluster=devnet)
and [claim](https://explorer.solana.com/tx/24rbxcUfrKD3pbrCWZTw6yKAV47PZUkgw7CwLCWcR5aYMTFPqK8tjUNk43eCy9YqVGv2MrYD8AakpwHHiNyrrQFd?cluster=devnet)
of 20.30 mUSDC. The same cycle ran from the app on an Android emulator with Solana Mobile's fakewallet on 3 and
4 December, and from the judges' page on Render; every run is in `docs/EVIDENCE.md`.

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
npm test   # 15 tests: pricing, touch frequency, the replay's low, the keeper's decisions, the Phoenix reader
```

The judges' page is served by the same process at `/try`; set `MECHA_SANDBOX_KEYPAIR` to a second devnet keypair
for the test wallet that buys its covers. Keypair variables take a file path or the keypair's JSON array.
`render.yaml` deploys it as a free Render web service.

The house funds each cover's market before the trader signs, so the API caps covers waiting for a signature (3
per wallet and 10 in total over 10 minutes), caps the payout at 50 mUSDC, and refuses a cover the house can't
fund. `MECHA_DEVNET_RPC` points it at a dedicated devnet RPC instead of the public one.

Scripts in `backend/scripts/`, run with `npx tsx`, devnet keypairs only:
- `e2e-replay.ts`: buys a replay cover with a test keypair (`MECHA_TRADER_KEYPAIR`), waits for the touch and
  the resolution, and claims.
- `e2e-live-no-touch.ts`: buys a live cover 15% under the SOL mark for an hour and waits for the NO resolution.
- `try-to-cheat.ts`: the four attempts to cheat, sent with preflight off; writes `results/attacks-<date>.json`.
- `pitch-stats.ts`: the figures in "The problem".
- `save-candles.ts`: saves the year of SOL candles the API falls back to when no Binance host answers.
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
4. In the app, tap "Need test mUSDC? Get it free".

## What was built when

Before the hackathon (24 November 2026): the idea, the market research and a throwaway pm-AMM spike. They are
not in this repo.

During the hackathon: everything in this repo. The first commit is `53e5e5e`, on 2 December 2026 at 16:53
(UTC−4); `git log --date=short --format=%ad | sort | uniq -c` lists the commits per day. The app started from
Solana Mobile's `expo-kit-wallet` template (Apache-2.0).

## License

MIT. The app started from Solana Mobile's `expo-kit-wallet` template (Apache-2.0). `.claude/skills/` holds
four agent skills from [solana-mobile/solana-mobile-skills](https://github.com/solana-mobile/solana-mobile-skills)
(Apache-2.0).
