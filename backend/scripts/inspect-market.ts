// Read a pm-AMM market account on devnet and compare its liquidity with the seeded-pool model.
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { phi, phiInv, priceFromReserves } from "@pm-amm/sdk/math";

const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const MUSDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const connection = new Connection("https://api.devnet.solana.com", "confirmed");
const provider = new AnchorProvider(connection, new Wallet(Keypair.generate()), {});
const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, MUSDC);

const [marketArg, depositArg] = process.argv.slice(2);
if (!marketArg || !depositArg) throw new Error("usage: inspect-market <marketPda> <depositUsdc>");
const m = await client.fetchMarket(new PublicKey(marketArg));
if (!m) throw new Error("market not found");
const n = (x: { toString(): string }) => Number(x.toString());
const start = n(m.startTs), end = n(m.endTs);
const lZero = n(m.lZero);
const seed = (m as any).initialPriceBps / 10_000;
console.log({ start, end, durationSecs: end - start, lZero, reserveYes: n(m.reserveYes), reserveNo: n(m.reserveNo), totalLpShares: m.totalLpShares.toString(), seed, resolved: m.resolved });
const lEffAtStart = lZero * Math.sqrt(end - start);
const deposit = Number(depositArg) * 1e6;
const modelLEff = deposit / phi(phiInv(seed));
console.log({ lEffAtStart, modelLEffAtStartMicro: modelLEff, ratio: lEffAtStart / modelLEff });
console.log("price now (if live):", priceFromReserves(n(m.reserveYes), n(m.reserveNo), Math.max(lZero * Math.sqrt(Math.max(end - Date.now() / 1000, 1)), 1)));
