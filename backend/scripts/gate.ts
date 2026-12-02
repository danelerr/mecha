// Gate test (devnet): quote a cover from history, create its market, buy at the executable price,
// freeze before the barrier, check whether a third party can reopen the market, resolve, and claim.
// The touch is simulated: on devnet the house resolves YES, as the replay mode will.
import { writeFileSync, mkdirSync } from "node:fs";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { devnetClient, explorerTx, loadKeypair, MUSDC } from "../src/config.js";
import { fetchHourlyCandles } from "../src/history.js";
import { estimatePrice } from "../src/pricing.js";
import { liveQuote, pushDownTo, withdrawAll } from "../src/market.js";
import { MIN_SEED_PRICE } from "../src/amm.js";
import { markPrice } from "../src/phoenix.js";

const PAYOUT = 20; // mUSDC paid if the cover triggers
const POOL_MULTIPLE = 10; // house liquidity per unit of payout
const DURATION_SECS = 360; // pm-AMM needs more than 300 s
const log: Record<string, unknown> = { startedAt: new Date().toISOString() };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const trader = loadKeypair("MECHA_TRADER_KEYPAIR");
const H = devnetClient(house);
const T = devnetClient(trader);

async function musdc(owner: PublicKey): Promise<number> {
  try {
    const b = await H.connection.getTokenAccountBalance(getAssociatedTokenAddressSync(MUSDC, owner));
    return Number(b.value.uiAmount);
  } catch {
    return 0;
  }
}

// 1. Quote: a 10x long on Phoenix's SOL mark, liquidated 7.7% lower, covered for 8 hours.
const mark = await markPrice("SOL");
const level = +(mark * (1 - 0.077)).toFixed(2);
const candles = await fetchHourlyCandles("SOLUSDT", 365);
const price = estimatePrice(candles, { distance: 0.077, hours: 8 });
log.quote = { mark, level, ...price };
console.log(`SOL mark ${mark}, level ${level}, quoted probability ${(price.quotedProbability * 100).toFixed(2)}%`);

// 2. The house creates the cover market seeded at the quoted probability.
log.balancesBefore = { house: await musdc(house.publicKey), trader: await musdc(trader.publicKey) };
const created = await H.client.send.createMarket({
  name: `SOL<=${level} 8h`,
  durationSecs: DURATION_SECS,
  initialPriceBps: Math.round(Math.max(price.quotedProbability, MIN_SEED_PRICE) * 10_000),
  depositUsdc: PAYOUT * POOL_MULTIPLE,
});
const market = new PublicKey(created.marketPda);
log.create = { market: created.marketPda, tx: explorerTx(created.signature) };
console.log("market", created.marketPda, explorerTx(created.signature));
const push = await pushDownTo(H.client, market, price.quotedProbability);
log.pushDown = push && { usdc: push.usdc, tx: explorerTx(push.sig) };
if (push) console.log(`house bought NO with ${push.usdc.toFixed(4)} mUSDC to move the price to the quote`, explorerTx(push.sig));

// 3. Executable quote from the live pool, then the trader buys exactly that.
const q = await liveQuote(T.client, market, PAYOUT);
log.executableQuote = q;
console.log(`pool price ${(q.poolPrice * 100).toFixed(2)}%, premium ${q.premium.toFixed(4)} for ${PAYOUT} payout (markup ${q.markup.toFixed(2)}x)`);
const premiumMicro = Math.ceil(q.premium * 1e6);
const buySig = await T.client.send.swap(market, "usdcToYes", premiumMicro, Math.floor(PAYOUT * 0.99 * 1e6));
const yesMint = (await T.client.fetchMarket(market))!.yesMint;
const yesBought = Number((await T.connection.getTokenAccountBalance(getAssociatedTokenAddressSync(yesMint, trader.publicKey))).value.uiAmount);
log.buy = { tx: explorerTx(buySig), premium: premiumMicro / 1e6, yesBought };
console.log(`bought ${yesBought} YES for ${premiumMicro / 1e6}`, explorerTx(buySig));

// 4. Pre-emptive freeze: the house pulls its liquidity, then a buy must fail.
const freezeSig = await withdrawAll(H.client, market, house.publicKey);
log.freeze = { tx: freezeSig && explorerTx(freezeSig) };
try {
  await T.client.send.swap(market, "usdcToYes", 1_000_000, 1);
  log.buyAfterFreeze = "UNEXPECTED: buy succeeded";
} catch (e) {
  log.buyAfterFreeze = `failed as expected: ${String((e as Error).message).slice(0, 160)}`;
}
console.log("buy after freeze:", log.buyAfterFreeze);

// 5. Third-party reopen: the trader adds 5 mUSDC of liquidity, then tries to buy again.
try {
  const reopenSig = await T.client.send.depositLiquidity(market, 5);
  log.thirdPartyDeposit = explorerTx(reopenSig);
  try {
    const sig = await T.client.send.swap(market, "usdcToYes", 500_000, 1);
    log.buyAfterReopen = `succeeded: the market reopened (${explorerTx(sig)})`;
  } catch (e) {
    log.buyAfterReopen = `failed: ${String((e as Error).message).slice(0, 160)}`;
  }
} catch (e) {
  log.thirdPartyDeposit = `failed: ${String((e as Error).message).slice(0, 160)}`;
}
console.log("third-party deposit:", log.thirdPartyDeposit, "| buy after reopen:", log.buyAfterReopen);

// 6. Simulated touch: after expiry the house resolves YES and the trader claims.
const end = Number((await H.client.fetchMarket(market))!.endTs.toString());
const waitMs = Math.max(end * 1000 - Date.now() + 5_000, 0);
console.log(`waiting ${Math.round(waitMs / 1000)} s for expiry`);
await sleep(waitMs);
const resolveSig = await H.client.send.resolveMarket(market, "yes");
log.resolve = explorerTx(resolveSig);
const beforeClaim = await musdc(trader.publicKey);
const claimSig = await T.client.send.claimWinnings(market);
const afterClaim = await musdc(trader.publicKey);
log.claim = { tx: explorerTx(claimSig), received: +(afterClaim - beforeClaim).toFixed(6) };
console.log(`resolved YES ${explorerTx(resolveSig)}; trader claimed ${log.claim && (log.claim as any).received}`);
log.balancesAfter = { house: await musdc(house.publicKey), trader: afterClaim };

mkdirSync("results", { recursive: true });
const file = `results/gate-${Date.now()}.json`;
writeFileSync(file, JSON.stringify(log, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2));
console.log("saved", file);
