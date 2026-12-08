# Mecha

[![Tests](https://github.com/danelerr/mecha/actions/workflows/test.yml/badge.svg)](https://github.com/danelerr/mecha/actions/workflows/test.yml)

Cover for a perp position's liquidation price, bought by the hour from an Android phone. If the price touches
your liquidation level while the cover is open, it pays the amount you chose, even if the price recovers before
the cover ends. *Mecha* is Spanish for a candle's wick.

**Pitch video (2:44):** [youtu.be/BICz5XLEPIg](https://youtu.be/BICz5XLEPIg).
**Try it without a wallet:** [mecha-api-hlg0.onrender.com/try](https://mecha-api-hlg0.onrender.com/try).
**On Android:** [mecha.apk](https://github.com/danelerr/mecha/releases/tag/v1.0.0), with Solflare (or any Mobile Wallet Adapter
wallet) set to devnet; the app gives you test mUSDC.
**Devnet only, with test tokens.** Phoenix is only read, never traded. Built for the Solana Perps and Prediction
Markets hackathon, 2–8 December 2026.

<p>
  <img src="docs/screens/cover-2026-12-06.png" width="250" alt="Cover screen on a Samsung S23: pay 0.28 mUSDC, get 20 if SOL touches the liquidation price of a 10x long">
  <img src="docs/screens/chart-2026-12-07.png" width="250" alt="The 3 December wick on the phone: touched 62.35 at 12:10, where a cover pays, and back to 66.24">
  <img src="docs/screens/cover-details-2026-12-07.png" width="250" alt="A claimed cover: paid 0.28, payout 20, touched 62.35, with links to the purchase, the touch on chain, the settlement and the market">
</p>

## The problem

A 10x long on SOL is liquidated by a 7.7% drop. On 3 December 2026 SOL fell from 67.74 at 07:00 UTC to 62.35 at
12:10 and was back at 66.24 by 15:00. A trader who held that long without watching the screen was liquidated at
the bottom of a move that was already over. Over the year to 4 December 2026, SOL fell 7.7% inside an 8-hour block
7 times out of 1,095, and all 7 times it closed the block back above that level (Binance SOLUSDT hourly candles;
`npx tsx scripts/pitch-stats.ts` in `backend/` reproduces it).

What traders have today does not pay in that case:
- **A stop-loss** closes the position, and can fill below the liquidation price in a fast move.
- **Option-based protection** settles on the price at expiry. Bybit's
  [Perp Protect](https://www.bybit.com/en/help-center/article/Perp-Protect) uses the average index over the last
  30 minutes, and its own Example 2 is this case: the position is liquidated, the price comes back, it pays nothing.
- **Synthetix's ["wick insurance"](https://blog.synthetix.io/wick-insurance/)** (December 2025) delays a
  liquidation on its own exchange for a few minutes. It keeps the position open, and pays nothing if the move lasts.

A trader on BitcoinTalk, April 2025: "Both of Solana and SUI dropped till my liquidation price and bounced back"
([thread](https://bitcointalk.org/index.php?topic=5537476.0)).

People already pay for the pieces of this:
- **The payout exists, as a bet.** Polymarket's "Will Bitcoin dip to $90,000 by December 31, 2025?" resolved YES if
  any Binance one-minute candle had a low at or under the level: Mecha's rule, on the same data. The 2025 group of
  these markets, up and down, traded USD 188.75M
  ([event data](https://gamma-api.polymarket.com/events?slug=what-price-will-bitcoin-hit-in-2025)). It is not tied
  to anyone's position.
- **Protection from liquidation sells.** DeFi Saver, which rebalances Aave loans before they are liquidated for a
  0.25% fee, shows USD 372M+ currently under automation ([defisaver.com](https://defisaver.com/features/automation),
  read on 6 December 2026). That is lending, not perps.

Mecha puts the touch payout on the trader's own perp position, by the hour.

Mecha pays on the **touch** during the window. The demo replays the 3 December wick, because a liquidation can't
be caused on demand; a live cover watches Phoenix's SOL mark instead.

## Terms used here

| Term | Meaning |
|---|---|
| Cover | Pays the amount you chose if SOL's price touches a level before a set time. You pay a premium for it |
| pm-AMM | An automated market maker for outcome tokens on Solana, built by a third party ([PREDICT](https://predict-pm-amm.dev)). Each cover is its own pm-AMM market, and the cover is that market's YES token |
| House | Mecha's devnet wallet. It funds each market and provides its liquidity, so it is the other side of every cover |
| Cover program | Mecha's own Solana program ([`EAdJK7…s6yg`](https://explorer.solana.com/address/EAdJK7DYWgqE4XTuGCWU7p926Buz6UE9BXf2AyqTs6yg?cluster=devnet)). Since 8 December it creates each cover's market, records the touch and resolves the market by that record, so the house can't choose the result |
| Keeper | Mecha's server process. It watches the price, stops the house selling near the level, records the touch in the cover program and asks the program to resolve |
| mUSDC | Test USDC on devnet |
| Replay | The recorded 3 December prices, played in about seven minutes |

## At a glance

| | |
|---|---|
| Who it is for | A trader holding a leveraged SOL long on Phoenix (for example from Solflare Perps) who can't watch the screen tonight |
| Try it, no wallet | [mecha-api-hlg0.onrender.com/try](https://mecha-api-hlg0.onrender.com/try): one button runs a full cover on devnet, about six minutes |
| Proof | [`docs/EVIDENCE.md`](docs/EVIDENCE.md), and the same runs as data in [`docs/evidence.json`](docs/evidence.json) |
| Tests | `cd backend && npm test`: 16 tests (pricing, the keeper's decisions, the replay, the Phoenix reader, reading covers back from their memos), run by [GitHub Actions](https://github.com/danelerr/mecha/actions/workflows/test.yml) on every push |
| Program | [The cover program](#the-cover-program): Rust, `program/`, deployed on devnet as [`EAdJK7…s6yg`](https://explorer.solana.com/address/EAdJK7DYWgqE4XTuGCWU7p926Buz6UE9BXf2AyqTs6yg?cluster=devnet) |
| Audit | [Audit the house](#audit-the-house): every market the house or the program created, checked against its touch, from chain data |
| Built | During the hackathon, from 2 December 2026 (first commit `53e5e5e`); see [What was built when](#what-was-built-when) |
| For AI reviewers | [`AGENTS.md`](AGENTS.md): what is where, how to verify each claim, and the addresses involved |

## Claims and where they are proven

| Claim | Proof on devnet |
|---|---|
| A full cover works from the Android app, signed with Solflare through Mobile Wallet Adapter | Wallet `FLaV…roAK` on a Samsung S23, 6 December: [buy](https://explorer.solana.com/tx/2wXXsdRQg9SNuUt2ngnTyDbhng15uP7E7PTBzKnXVBEQ4abKHkEVXGL2CebxPWLgkNGU9uXwyLh1AFu49b8672bJ?cluster=devnet), [claim of 20.30 mUSDC](https://explorer.solana.com/tx/24rbxcUfrKD3pbrCWZTw6yKAV47PZUkgw7CwLCWcR5aYMTFPqK8tjUNk43eCy9YqVGv2MrYD8AakpwHHiNyrrQFd?cluster=devnet) |
| The payout is held by the market from the purchase: the house can't take it back | The house [withdrew all its liquidity](https://explorer.solana.com/tx/2Huhq3MwnFCdEgQnk8qff59iLdVgTkYF43JjrhqAX21K5di1qN6uRv8tdH2y4a3L86mfgAMeYW6xo4fahuHAabxQ?cluster=devnet) from the market, and the [claim](https://explorer.solana.com/tx/3kL5i3hnTTp2umK3D4XczGuhG6RjBLc97uvyUxc2U6yWvgHaBUbFvrbTzQLASzCrR2K6i7zNUjRdM2VMizTT1s6x?cluster=devnet) still paid 20.38 mUSDC |
| Each touch is published on chain before the market can be resolved | [Memo](https://explorer.solana.com/tx/4rsZfQcLZ7mAvsgMyr93sjFWNGa4wNxJa8qgskyv97TbTLmonZF5G3qbmbtTbkPRmhgURsmRN8Zd225jJv8nBa54?cluster=devnet) with price, level, time and source, 5 s after the keeper saw it |
| The house can't choose the result: the cover program creates the market and resolves it by the recorded touch | [The cover program](#the-cover-program): the house's own attempt to resolve NO after a touch, refused on chain, and a full cover through the program from the API, claimed for 20.11 mUSDC |
| A judge can run a full cover without a wallet | The judges' page; a [run on Render](docs/EVIDENCE.md#5-december-2026-the-judges-page-on-render-a-full-run-with-no-wallet) with every step linked |
| The price is estimated from data, and each step is shown | A year of hourly SOL candles, this week's volatility and a 1.5× margin ([Pricing](#pricing)) |

**Try to cheat it.** Four attempts sent to devnet with the client-side check turned off, so the pm-AMM program
answered each one on chain (`backend/scripts/try-to-cheat.ts`, 5 December 2026):

| Attempt | What the program did |
|---|---|
| The house resolves the market before the cover window ends | [Rejected: MarketNotExpired (6003)](https://explorer.solana.com/tx/5y5C6bg7AfPxEz8xZraxne1MdieXg6oDoR8JQM3KuHtA8k3wgArS7vs9btukkN5n1wXXDMFwqnUsiqTrxxaG7HcX?cluster=devnet) |
| A wallet that did not create the market resolves it | [Rejected: Unauthorized (6008)](https://explorer.solana.com/tx/2T35VsMGbzYxYpyGRg2i8Goo73f5cGtcFwm1WE9dsCEtXBPEDjS3DUKL4ofCejnKNqMYgrxxVdnBbLxjkQKnsp6j?cluster=devnet) |
| A trader buys cover after the house stopped selling, with the price at the level | [Rejected: InsufficientLiquidity (6004)](https://explorer.solana.com/tx/4W8Sb5SREmM27WpN1FPrmhG2dR7mWHZ7ZZxgwNoWGr42PJTuYsa3c8Pke892HCk2g3UsYXTBXPFepCo7wGdQUGm6?cluster=devnet) |
| A trader claims a payout on a cover that lost | [Paid 0 mUSDC and burned the 6.48 losing tokens](https://explorer.solana.com/tx/YRjXjnYjy3aQ8kX1auePtVSwugPoeyPb1s2hdVyHjyYEeLDcMpX7gUkLbiu7xe7zCLCAcbYAJT92E2p8WsbBPdR?cluster=devnet) |

Those attempts ran against markets the house created, which pm-AMM lets the house alone resolve: nothing there
stopped a NO after a touch. Since 8 December the cover program creates the markets instead, and the same attempt
is refused; see [The cover program](#the-cover-program).

**The hackathon's criteria, and where to see each one:**

| Criterion | Where |
|---|---|
| A real user and problem | [The problem](#the-problem) and the user in [At a glance](#at-a-glance) |
| A working end-to-end demo | The judges' page; [Evidence](#evidence-devnet) for every devnet run, including from the Android app |
| A reason it belongs on Solana | [Why Solana](#why-solana) and [Why pm-AMM](#why-pm-amm) |
| Quality of execution | The attempts above, `npm test` in `backend/`, and [What we measured](#what-we-measured) |

## How it works

```
 Android app (Expo, Mobile Wallet Adapter)                Mecha API + keeper (devnet)
 ─────────────────────────────────────────                ──────────────────────────────
 1. Read the position ── Phoenix public API (mainnet, read-only): liquidationPrice, mark
 2. Quote ─────────────────────────────────────────────►  touch probability from a year of SOL
                                                          prices, adjusted for current volatility
 3. Cover ─────────────────────────────────────────────►  the cover program opens a pm-AMM market
                                                          "SOL ≤ level before T", seeds it at the
                                                          quote, returns the unsigned buy tx
 4. Wallet signs the buy (the trader approves in the wallet)
                                                          keeper, every second:
                                                          · price within 1.5% of the level → house
                                                            pulls its liquidity (stops selling),
                                                            and 25 s before expiry it does too
                                                          · price ≤ level → records the touch in
                                                            the cover program (and a memo: price,
                                                            level, time, source)
                                                          · after expiry → the program resolves:
                                                            YES if a touch was recorded, else NO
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

- **You don't trust the house with the payout.** The cover is the YES token of a pm-AMM market, backed by the
  market's collateral. On 5 December the house withdrew all its liquidity from a market and the trader's claim
  still paid 20.38 mUSDC (links under [Evidence](#evidence-devnet)).
- **You don't trust it with the result.** Since 8 December the cover program creates each market, so pm-AMM lets
  only the program resolve it, and the program resolves by its record: YES if a touch was recorded before the end,
  NO otherwise. Anyone can trigger it. When the house tried to resolve NO directly after a touch, pm-AMM refused
  it (next section).
- **You do trust the keeper to report a touch.** It reads the price and records the touch in the program; a
  record can't be changed or removed, and can't be made after the end. With an oracle's signed price verified on
  chain, the program would check the touch itself; that is the next step. Covers opened before 8 December were
  resolved by the house, with each touch published in a memo first.

### Audit the house

`npx tsx scripts/audit-house.ts` in `backend/` (no keypair needed) reads from devnet every market the house
or the cover program created, every touch memo it published and every resolution, and flags any market resolved NO after a published
touch. It does not use Mecha's database. The judges' page shows the same audit, live. On 8 December, at 16:48 UTC:

| Markets created | By the cover program | Touches recorded | Resolved YES | Resolved NO | NO after a touch |
|---|---|---|---|---|---|
| 49 | 5 | 21 | 42 | 7 | 0 |

The 21 YES resolutions without a memo are from before the memo existed (5 December); the house's markets include
the throwaway spike of 24 November. Two test markets left open by an interrupted script were resolved NO on
6 December, with no touch published for either. Five replay covers lost in Render restarts on 8 December had
their touch published late, marked as such, and were resolved YES (`scripts/resolve-orphans.ts`).

### The cover program

`program/src/lib.rs`, about 250 lines of Rust, deployed on devnet as
[`EAdJK7DYWgqE4XTuGCWU7p926Buz6UE9BXf2AyqTs6yg`](https://explorer.solana.com/address/EAdJK7DYWgqE4XTuGCWU7p926Buz6UE9BXf2AyqTs6yg?cluster=devnet)
on 8 December ([deploy](https://explorer.solana.com/tx/fNsB2uXw7hqT5SwV66hrb5xWzXKWbn6YdxrNd3Tvy5475VQDNXBwt7b32cSGh9mut9DWAXtu52CAko17VXPytgZ?cluster=devnet)). pm-AMM lets only a market's creator
resolve it, so the program creates each cover's market through its own address (a PDA) and keeps a record per
cover:

1. `create_cover` (house only): creates the pm-AMM market with the program's address as its authority, and the
   record with the market's end. The house then funds the market and buys NO to the quote, as before.
2. `report_touch` (keeper only): records the touch's price and time. Refused after the end, and refused if a
   touch is already recorded, so a record can't be changed or removed.
3. `resolve` (anyone, after the end): resolves the market YES if a touch was recorded and NO otherwise.

Buys, liquidity and claims still go straight to pm-AMM, so the app did not change. What is left to trust is the
keeper reporting a touch that happened; with an oracle's signed price verified on chain, the program would check
it itself. Pyth's price service answered "unauthorized" without an account on 5 and 8 December, and the demo
replays a past day that an on-chain oracle has no price for.

**Try to cheat the program** (`backend/scripts/try-to-cheat-program.ts`, 8 December, preflight off so each
program answered on chain; market A had a touch recorded, market B did not):

| Attempt | What happened |
|---|---|
| The keeper changes the touch it recorded on A | [Refused: AlreadyTouched (5)](https://explorer.solana.com/tx/24MG6wW8JCnAG47Y7dExDkHVbZA31Z6zWHNvJju9aBHgiQ5YqkCTbXDBW94mU58km3EnF9jiYVHxqpNXzvviW6s2?cluster=devnet) |
| Anyone resolves A before it ends | [Refused: NotEnded (6)](https://explorer.solana.com/tx/2uV2WPk6LQQdDtftJa4r6dxdu7t8r9YZBwLNpgzWQRc7FK89WtxQBs7rUX29EdhMkev9t6oN5vew25NjmVMiK2P7?cluster=devnet) |
| The house resolves A NO directly in pm-AMM, after a recorded touch | [Refused by pm-AMM: Unauthorized (6008)](https://explorer.solana.com/tx/5sSCg4Y8NpVNMnivja5j2esq91bH1PN8qf5wFsaVv9fRWkuDfsEdsdXJE4Yyf95DBwToxDcuQxALXvJMd5G6Xe36?cluster=devnet) |
| The keeper records a touch on B after it ended | [Refused: Ended (4)](https://explorer.solana.com/tx/54UiJ2JzgSxnNCuMdj8NeZrErftPPwb6uG8ozBu35iAtBqmaynEK1ZihtBFZwyxTtt8KdVmYcyvhf3oPXN4bZqPF?cluster=devnet) |
| A wallet that is not the house resolves A through the program | [Resolved YES](https://explorer.solana.com/tx/2BWMAMt6NGtik48YXDo3hCENTRSyQ3QYemNY7C4wuMwYqCGfUS8m1x7LxqGGFhvjHafka1K6mHgtHTtcXDhnMqL4?cluster=devnet) |
| A wallet that is not the house resolves B through the program | [Resolved NO](https://explorer.solana.com/tx/oRmtUJ5Vk3Nr6d5iBGRw45PwKgD6jofPsSSRe4EcELiyvHazZEh353H5zpWjvH4yYkrZ6cC5AFkjgajkBkTj5sF?cluster=devnet) |

**A full cover through the program, from the API** (8 December, test keypair, `scripts/e2e-replay.ts`):
[buy](https://explorer.solana.com/tx/26V1HYNRG1BwbzjvpTMC4LuNyYDvUcvmY9a6WEoiC7Fh6NSBLaZr18hni8kzBeHfBkcaZw4yJEV5Khe4X1iMvtjx?cluster=devnet) →
[touch recorded in the program](https://explorer.solana.com/tx/23qcEM6gH8TDMU1JWBEHKjHkh94sdHbzh2gr6UgkNdWfFXrzNy9rkKvA4KP186CGDuupy9nzc5wqz6aJ5UQcnJQQ?cluster=devnet) →
[resolved YES by the program](https://explorer.solana.com/tx/4K7XWAxUP5GyzbRpuqrGDd7pEQyRRnKD9S218R84zhn1K7EbhR9zeJhb3Meg6yhCFNWtoioRjAS2zSYrzkMceBNf?cluster=devnet) →
[claim of 20.11 mUSDC](https://explorer.solana.com/tx/4VMK5U6GiNQvt4JHKiwgh5gjUEBZ3zJzGKTuqBJLDg9PveiYFXiHkG3xogG5xc61fmemU97EM8Wz4gwANaDdpLGR?cluster=devnet).

**Build and deploy.** The last Solana CLI built for Windows (1.18) can't read SBPF v3, which devnet now
requires, so the program is built with platform-tools v1.58 directly and deployed with a script:

```sh
cd program
<platform-tools>/rust/bin/cargo build --release --target sbpfv3-solana-solana
<platform-tools>/llvm/bin/llvm-objcopy --strip-all target/sbpfv3-solana-solana/release/mecha_cover.so target/deploy/mecha_cover.so
cd ../backend && MECHA_PROGRAM_KEYPAIR=... npx tsx scripts/deploy-program.ts   # buffer, write, deploy
```

## Why Solana

Each piece Mecha joins is already a Solana program or app the trader uses: the position is on Phoenix, a perps
exchange on Solana; the wallet is Solflare, which trades on Phoenix in its own Perps tab and signs for Mecha
through Mobile Wallet Adapter on the same phone; and the cover is a pm-AMM outcome token. The next step, a cover
button next to the position in the wallet, needs all three on one chain. Every claim about a cover can also be
checked by anyone from public data, as the audit above does.

A cover for one night costs cents, so the fees around it have to cost less. With Solflare on the S23, the buy and
the claim cost 145,000 lamports each, Solflare's priority fee included: 0.00029 SOL for the whole cover, under
2 US cents, against a premium of 0.27 mUSDC. The buy also set aside about 0.0015 SOL of rent for the token
accounts, returned when the claim closed them. Without a priority fee (the test keypair), each transaction cost
5,000 lamports. Each one confirmed in seconds.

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
- **The 3 December chart**, drawn with Skia: the replay draws the fall, marks where Mecha pays at the touch and
  where the price came back. Pinch to zoom, drag to pan, hold to read a candle.
- **My covers.** Each cover says in one sentence what happened and what comes next ("If SOL touches 62.52
  before 23:33, you get 20 mUSDC"), with its state, a sparkline with the level and the touch, a time bar, where
  the touch price came from, the Claim button, and links to the buy, the touch memo and the settlement.
- Light and dark themes, and a three-screen welcome before the first cover.

## Pricing

The price is estimated from a year of SOL prices (`backend/src/pricing.ts`):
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
liquidity of 10× the payout, it was about 1.4× the quoted probability in our tests. The buy is quoted on the pool
as it will be a minute later, to leave time to approve, so a buy that lands sooner gets a little more YES: the
claims paid 20.22 to 20.38 mUSDC for a 20 mUSDC cover.

A log-normal model with SOL's at-the-money implied volatility puts an 8-hour −7.7% touch near zero, while it
happened in 0.71% of the year's 8-hour windows: the moves that liquidate are jumps.

## What we measured

| Finding | Detail |
|---|---|
| pm-AMM refuses seeds under 1% | `initialize_market` fails under 100 bps (checked by simulation, `scripts/probe-min-price.ts`). The house seeds at 1% and buys NO down to the quote |
| Depth per deposit | A deposit D seeded at 1% gives an effective liquidity of D / 2.33 (checked against an on-chain market). Pool liquidity of 10× the payout → ~1.4× markup; 50× → ~1.1× (`scripts/liquidity-table.ts`) |
| Reserves lag the liquidity | pm-AMM's liquidity shrinks with √(time to expiry), but the stored reserves are those of the last accrual; the next swap rescales them first. Quoting from the stored reserves overstated what a premium buys, and buys failed with `SlippageExceeded` by about 0.1%. The API now rescales them and quotes the pool as it will be a minute later, to leave time to approve: model 20.30 YES, chain 20.29 (`scripts/probe-slippage.ts`) |
| A quick approval failed | The wallet sends the transaction, and RPC `sendTransaction` simulates it at "finalized" unless told otherwise. A buy built on a "confirmed" blockhash and approved within ~15 seconds failed in fakewallet with "Blockhash not found". The API now uses a finalized blockhash, which still leaves about 45 seconds to approve; the buy above was approved within two seconds |
| A replay tick can step over the wick | In a replay a minute lasts under a second, so sampling the price at each check recorded the touch at 62.50 instead of 62.35. The keeper now takes the lowest candle played since its previous check |
| In a replay the house can stop selling late | A keeper step that sends a transaction takes about 3 seconds, while the replay plays several recorded minutes. On 6 December the house stopped selling at 62.80, 0.44% above the level, rather than near the 1.5% buffer. In a live cover the price moves in real time, and a one-second check is much finer |
| A wallet's signature is not a landed transaction | On 8 December Solflare returned a signature for a claim that never reached a block, and the app showed it as claimed. The app now shows a buy or a claim only once the trader's YES balance changes on chain, and says the network dropped it otherwise. The claim in the pitch video was sent again and [landed](https://explorer.solana.com/tx/4tMTcofW4ncv4cXUh5XaYP13Ks6o3BaSveS9cTJqFyn79rNSXkLt3p42ZLQDEjGgFvogqgMZLMZhaEeb7CcQCHus?cluster=devnet) |
| The test-token faucet runs out | The pm-AMM devnet faucet has a daily cap shared by everyone, and on 8 December it answered 429 for hours. When it refuses, the house sends 5 mUSDC of its own to wallets holding less, up to 100 wallets a day |
| A restart forgot the open covers | Render's free plan keeps no disk, so a deploy or a restart emptied `data/covers.json` and the keeper stopped watching covers in progress. Each cover's terms are now published in a memo when it opens, and on start the API reads the house's memos back, touches included (`src/recover.ts`). Tested by killing the API after a touch and deleting its file: the cover came back, resolved YES and paid 20.11 mUSDC |
| The house's result | In a test where the price touched, the house lost the payout minus the premium, plus about 0.2 mUSDC in fees |

## Evidence (devnet)

**Traction, counted from chain** (`npx tsx scripts/traction.ts 2026-12-02` in `backend/`).
Since 2 December the house opened 40 pm-AMM markets. Four wallets we control (Solflare on a Samsung S23, an emulator
wallet, a script keypair and the judges' page wallet) bought 27 covers for 13.36 mUSDC and claimed 21 payouts worth
427.11 mUSDC; most runs replay the 3 December wick, which touches by design. One wallet we do not control,
`961uWJ…oiLY1`, bought 25 mUSDC of YES on a live one-hour cover (SOL ≤ 54.97) on 4 December
([transaction](https://explorer.solana.com/tx/pavwujKTwYGwcARmAcrFH8HLgkZhjd1nQYz7Gkkr1q6rmW5bJmJJYYwiw2U1dAiixzk8DUi8z9EncD8Zk86kCL2?cluster=devnet));
the price did not touch and the market resolved NO.

**Touch and payout** (test keypair). The full cycle on the 3 December replay, at the demo's price, with the touch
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

**No touch** (live cover). A live cover for one hour, its level 15% under the SOL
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
npm test   # 16 tests: pricing, touch frequency, the replay's low, the keeper's decisions, the Phoenix reader, cover memos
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
- `try-to-cheat-program.ts`: the attempts against the cover program; writes `results/program-attacks-<date>.json`.
  `test-program.ts` runs the program's rules once; `deploy-program.ts` deploys it.
- `pitch-stats.ts`: the figures in "The problem".
- `save-candles.ts`: saves the year of SOL candles the API falls back to when no Binance host answers.
- `balances.ts [address …]`: devnet SOL and mUSDC.
- `resolve-orphans.ts <market …>`: on 8 December five replay covers were lost in Render restarts, before covers
  were published on chain. It published each missed touch, marked as late, and resolved them YES, as the keeper would
  have. `inspect-markets.ts` prints what the chain says about a market.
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
