// Audits the house from public devnet data: every market it created, every touch memo it published, and every
// resolution. Prints a summary and any market resolved NO after a published touch. Needs no keypair.
//   npx tsx scripts/audit-house.ts [house address]
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { MUSDC, PM_AMM_PROGRAM_ID, PUBLIC_DEVNET_RPC } from "../src/config.js";
import { auditHouse } from "../src/audit.js";

const house = new PublicKey(process.argv[2] ?? "GWjF59Yu3SeKAzoVFn5RUTtmsZqj1mY5TuUDa97BMrDq");
// The public RPC: the audit needs getProgramAccounts and no key, so anyone can run it.
const connection = new Connection(PUBLIC_DEVNET_RPC, "confirmed");
// A throwaway signer: the audit only reads.
const provider = new AnchorProvider(connection, new Wallet(Keypair.generate()), { commitment: "confirmed" });
const client = PmAmmClient.fromProvider(provider, PM_AMM_PROGRAM_ID, MUSDC);

const a = await auditHouse(client, connection, house);
console.log(`house ${a.house}, checked ${a.checkedAt}`);
console.log(`${a.markets} markets created, ${a.touchesPublished} touches published, ${a.resolvedYes} resolved YES, ${a.resolvedNo} resolved NO`);
console.log(`resolved NO after a published touch: ${a.noAfterTouch}`);
console.log(`resolved YES without a published touch (after the memo existed): ${a.yesWithoutTouch}`);
const counts = new Map<string, number>();
for (const r of a.results) counts.set(r.verdict, (counts.get(r.verdict) ?? 0) + 1);
for (const [verdict, n] of counts) console.log(`  ${n}  ${verdict}`);
for (const r of a.results.filter((r) => r.verdict === "NO AFTER A PUBLISHED TOUCH")) {
  console.log(`FLAG ${r.market}: touch memo ${r.touch?.signature}, resolved NO`);
}
