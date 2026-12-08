// Cover records the keeper works through, persisted to a JSON file so a restart does not lose them.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

export interface PricePoint {
  at: number; // unix ms
  price: number;
  source: string;
}

export interface CoverRecord {
  market: string;
  trader: string;
  mode: "live" | "replay";
  replay?: string; // replay file name, e.g. "sol-2026-12-03"
  level: number; // pays if the reference price touches this level or lower
  startPrice: number;
  hours: number; // the window the price was quoted for
  payout: number;
  premium: number;
  quotedProbability: number;
  createdAt: number; // unix ms
  checkedAt?: number; // unix ms of the keeper's last replay check
  endTs: number; // unix seconds, market expiry
  buyTx?: string;
  frozen?: PricePoint & { tx: string | null; reason: "near-barrier" | "closing" };
  touch?: PricePoint & { tx?: string; memoTries?: number }; // tx: the memo that published the touch on chain
  lowest?: PricePoint;
  resolved?: { side: "yes" | "no"; tx?: string; at: number };
  houseSettleTx?: string;
  sandbox?: boolean; // bought for the judges' page by the server's own test wallet, which also claims
  claimTx?: string; // the sandbox wallet's claim
  program?: boolean; // opened through Mecha's cover program, which resolves it by the recorded touch
  touchReportTx?: string; // the touch recorded in the cover program
  touchReportTries?: number;
}

const FILE = process.env.MECHA_COVERS_FILE ?? "data/covers.json";

export class CoverStore {
  private covers = new Map<string, CoverRecord>();

  constructor() {
    if (existsSync(FILE)) {
      for (const c of JSON.parse(readFileSync(FILE, "utf8")) as CoverRecord[]) this.covers.set(c.market, c);
    }
  }

  get(market: string) {
    return this.covers.get(market);
  }

  all() {
    return [...this.covers.values()];
  }

  put(cover: CoverRecord) {
    this.covers.set(cover.market, cover);
    this.save();
  }

  save() {
    mkdirSync(FILE.replace(/[\\/][^\\/]*$/, ""), { recursive: true });
    writeFileSync(FILE, JSON.stringify(this.all(), null, 2));
  }
}
