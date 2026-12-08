// Counts what happened on chain in the house's markets, from mUSDC balance changes: covers bought (a wallet paid
// mUSDC into a market), payouts claimed (a wallet received mUSDC from one), and the wallets behind them. The
// README names the ones we control; the point is to give judges counted numbers instead of adjectives.
//   npx tsx scripts/traction.ts [since, e.g. 2026-12-02]
import { PublicKey } from "@solana/web3.js";
import { devnetClient, loadKeypair, MUSDC, PUBLIC_DEVNET_RPC } from "../src/config.js";
import { auditHouse } from "../src/audit.js";

const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const { client, connection } = devnetClient(house, PUBLIC_DEVNET_RPC);
const fast = devnetClient(house).connection;
const audit = await auditHouse(client, connection, house.publicKey);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const wallets = new Map<string, { bought: number; claimed: number; paid: number; received: number }>();
let deposited = 0;
let markets = 0;
const since = process.argv[2] ? Date.parse(process.argv[2]) / 1000 : 0;
for (const r of audit.results) {
  if (r.endTs < since) continue;
  markets++;
  const sigs = await fast.getSignaturesForAddress(new PublicKey(r.market), { limit: 100 });
  for (const s of sigs) {
    if (s.err) continue;
    const tx = await fast.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 });
    await sleep(60);
    if (!tx?.meta) continue;
    const delta = new Map<string, number>();
    for (const [list, sign] of [[tx.meta.preTokenBalances, -1], [tx.meta.postTokenBalances, 1]] as const) {
      for (const b of list ?? []) {
        if (b.mint !== MUSDC.toBase58() || !b.owner) continue;
        delta.set(b.owner, (delta.get(b.owner) ?? 0) + sign * Number(b.uiTokenAmount.uiAmount ?? 0));
      }
    }
    for (const [owner, d] of delta) {
      if (Math.abs(d) < 1e-9 || !PublicKey.isOnCurve(new PublicKey(owner).toBytes())) continue; // skip vaults (PDAs)
      if (owner === house.publicKey.toBase58()) {
        if (d < 0) deposited += -d;
        continue;
      }
      const w = wallets.get(owner) ?? { bought: 0, claimed: 0, paid: 0, received: 0 };
      if (d < 0) (w.bought++, (w.paid += -d));
      else (w.claimed++, (w.received += d));
      wallets.set(owner, w);
    }
  }
}

const total = [...wallets.values()].reduce((t, w) => ({ bought: t.bought + w.bought, claimed: t.claimed + w.claimed, paid: t.paid + w.paid, received: t.received + w.received }), { bought: 0, claimed: 0, paid: 0, received: 0 });
console.log(JSON.stringify({ markets, houseNetDeposits: +deposited.toFixed(2), ...total, paid: +total.paid.toFixed(2), received: +total.received.toFixed(2), wallets: Object.fromEntries([...wallets].map(([k, v]) => [k, { ...v, paid: +v.paid.toFixed(2), received: +v.received.toFixed(2) }])) }, null, 1));
