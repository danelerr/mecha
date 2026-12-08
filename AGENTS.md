# AGENTS.md

A guide for AI agents, and people, reviewing or working on Mecha. Everything runs on Solana devnet with test
tokens. The README explains the product; this file says where things are and how to check them.

## What Mecha is

An Android app that sells cover on the liquidation price of a leveraged SOL long. The trader picks a payout; if
the reference price touches the level before the cover ends, the cover pays that amount, even if the price
recovers. Each cover is its own binary market on pm-AMM: the trader holds YES, the house is the liquidity
provider. A keeper (`backend/src/keeper.ts`) watches the price, stops the house selling near the level,
publishes the touch on chain in a memo, resolves the market after it ends, and claims for the judges' page.

## How to verify each claim

| Claim | How to check |
|---|---|
| Unit tests pass | `cd backend && npm ci && npm test` (16 tests, no network) |
| A full cover works from a phone signed with Solflare | `docs/evidence.json`, run `s23-solflare-2026-12-06` |
| The payout is held by the market, not by the house | Same file, run `touch-memo-2026-12-05`: the house withdraws all its liquidity and the claim still pays |
| Each touch is published before resolution | The `touch` step of any run in `docs/evidence.json` (a Memo program transaction) |
| The house never resolved NO after a published touch | `npx tsx scripts/audit-house.ts` in `backend/` (no keypair; reads devnet only), or `GET /audit` on the judges' host |
| The house can't choose the result of a cover opened since 8 December | `backend/results/program-attacks-2026-12-08.json`: the house's direct NO after a recorded touch is refused by pm-AMM (Unauthorized); rerun with `npx tsx scripts/try-to-cheat-program.ts` (needs `MECHA_HOUSE_KEYPAIR` and `MECHA_SANDBOX_KEYPAIR`). Source: `program/src/lib.rs` |
| Cheating is answered by the program on chain | `backend/results/attacks-2026-12-05.json`; rerun with `npx tsx scripts/try-to-cheat.ts` in `backend/` (devnet keypairs in `MECHA_HOUSE_KEYPAIR` and `MECHA_TRADER_KEYPAIR`) |
| A judge can run a cover without a wallet | https://mecha-api-hlg0.onrender.com/try, or `POST /sandbox` then `GET /sandbox/latest` on the same host (a run takes about six minutes) |
| The price comes from data | `backend/src/pricing.ts` and `backend/test/pricing.test.ts`; `GET /quote?distance=0.077&hours=8&payout=20&mode=replay` returns each step |
| Built during the hackathon | `git log --reverse` starts at `53e5e5e` on 2 December 2026 |

## Repository map

| Path | What it holds |
|---|---|
| `app/src/features/mecha/mecha-feature-cover.tsx` | The buy screen: position (3 December replay or Phoenix read from the connected wallet), price breakdown, buy |
| `app/src/features/mecha/mecha-feature-covers.tsx` | Each cover's state, sparkline, links to its transactions, and the claim |
| `app/src/features/mecha/data-access/mecha-api.ts` | The app's client for the API |
| `app/src/features/mecha/ui/` | The Skia chart, theme and components |
| `backend/src/server.ts` | HTTP API, the judges' page (`/try`) and its sandbox runs |
| `backend/src/keeper.ts` | The keeper; `assess()` is its pure decision function |
| `backend/src/pricing.ts`, `history.ts` | Touch frequency over a year of hourly candles, volatility adjustment, margin |
| `backend/src/amm.ts`, `market.ts` | pm-AMM curve math, executable quotes, the house's freeze |
| `backend/src/tx.ts` | Unsigned buy and claim transactions for the trader's wallet |
| `backend/src/phoenix.ts` | Read-only Phoenix positions from its public API |
| `backend/src/audit.ts` | The audit of the house from chain data (markets, touch memos, resolutions) |
| `backend/src/replay.ts`, `backend/data/` | The recorded 3 December path and a saved year of SOL candles |
| `backend/scripts/` | End-to-end runs, the attack script and the measurements behind the README |
| `backend/web/try.html` | The judges' page |
| `docs/EVIDENCE.md`, `docs/evidence.json` | Every devnet run, as prose and as data |

## Addresses (devnet unless noted)

| What | Address |
|---|---|
| Mecha cover program (creates and resolves each cover's market since 8 December) | `EAdJK7DYWgqE4XTuGCWU7p926Buz6UE9BXf2AyqTs6yg` |
| Its authority PDA (the markets' creator) | `4p4mBk2U9tXagarnpuu9dVM8jXtmebB5qeA1RagtdhSJ` |
| pm-AMM program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| mUSDC (test collateral, 6 decimals) | `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` |
| Memo program (touch records) | `MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr` |
| House: funds every market and runs the keeper (created the markets before 8 December) | `GWjF59Yu3SeKAzoVFn5RUTtmsZqj1mY5TuUDa97BMrDq` |
| Judges' page test wallet | `G4VchavCBHYVRnBSpxxvXB9LwtLnzwyY7Ef15piyKaFY` |
| Phoenix (mainnet, read-only) | `https://perp-api.phoenix.trade` |

## Trust model, in one paragraph

The payout is held by pm-AMM: YES tokens are backed by the market's collateral, a market can be resolved only by
its creator and only after it ends, and nothing lets the house take a buyer's payout once the market pays YES.
Since 8 December the market's creator is Mecha's cover program (`program/src/lib.rs`), so only the program can
resolve it, and it resolves by its record: YES if the keeper recorded a touch before the end, NO otherwise, called
by anyone. A record can't be changed, removed or made after the end. What is still trusted is the keeper reporting
a touch that happened, from Phoenix's mark (live) or the recorded candles (replay); an oracle verified on chain is
the next step. Covers opened before 8 December were created and resolved by the house, with each touch published
in a memo first.

Fees, measured: with Solflare (priority fee included) the buy and the claim cost 145,000 lamports each; without a
priority fee, 5,000 each. The buy also sets aside about 0.0015 SOL of rent, returned at the claim.

## Working in this repo

- Devnet keypairs only, passed in `MECHA_HOUSE_KEYPAIR` and `MECHA_SANDBOX_KEYPAIR` (a path or the JSON array).
  Never commit a keypair; `config.ts` pins the RPC and the collateral to devnet.
- Run `npm run typecheck` and `npm test` in `backend/` before a commit.
- The app is Android only (Mobile Wallet Adapter). `.claude/skills/` holds Solana Mobile's agent skills.
