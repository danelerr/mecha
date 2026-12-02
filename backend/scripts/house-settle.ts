// After a cover market resolves, the house redeems whatever its withdrawn YES/NO tokens are worth.
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { devnetClient, explorerTx, loadKeypair, MUSDC } from "../src/config.js";

const marketArg = process.argv[2];
if (!marketArg) throw new Error("usage: house-settle <marketPda>");
const house = loadKeypair("MECHA_HOUSE_KEYPAIR");
const { connection, client } = devnetClient(house);
const market = new PublicKey(marketArg);
const m = (await client.fetchMarket(market))!;
const bal = async (mint: PublicKey) => {
  try { return Number((await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, house.publicKey))).value.uiAmount); } catch { return 0; }
};
console.log("house YES", await bal(m.yesMint), "NO", await bal(m.noMint), "mUSDC", await bal(MUSDC), "resolved", m.resolved, "winningSide", m.winningSide);
try { console.log("claimWinnings", explorerTx(await client.send.claimWinnings(market))); } catch (e) { console.log("claimWinnings failed:", String((e as Error).message).slice(0, 120)); }
console.log("after: YES", await bal(m.yesMint), "NO", await bal(m.noMint), "mUSDC", await bal(MUSDC));
