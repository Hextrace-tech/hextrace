import { type Address, type Hex, decodeEventLog, getAddress, parseAbi } from "viem";
import { type LogFilter, type RpcPool, getLogs } from "./rpc.ts";
import type { Store } from "./store.ts";

// The HEXTRACE Launch log index. Free RPCs only serve about the last 10,000 blocks of logs in big ranges (older ones
// need a paid "archive" plan), so the website and the bot could no longer list sales and bids a day and a half after
// they happened. The engine follows the chain anyway; this records every log of the launchpad's contracts as the
// blocks arrive (and once, slowly, from the deploy block), and serves them back through /api/logs.
// Only raw logs are kept, so the website decodes them with the same code as before.

/** Ethereum mainnet: Uniswap's contracts HEXTRACE Launch calls, and the ones it deployed (2026-12-19). */
export const LAUNCHPAD = {
  fromBlock: 26_658_692n,
  ccaFactory: "0x000000001F26a0044BaA66024e7b6599c61963F8",
  lbpStrategy: "0x00EEF584dB27dF0Ca0eC54EFDb4Ea360B5cb2000",
  launcher: "0x0000FffFBE8efE702c8703aE3477FF5dE3d319C0",
  instant: "0x04368ff2083177b1c429a8FEf36Da5CC18E86955",
  feeSplitter: "0x38b3EAb1Dd9aC3a3089BBC29545F924f33cdd8f1",
} as const;

const STATIC = [LAUNCHPAD.ccaFactory, LAUNCHPAD.lbpStrategy, LAUNCHPAD.launcher, LAUNCHPAD.instant].map((a) => a.toLowerCase());

const MIGRATOR_PARAMS =
  "(address token, address currency, uint64 migrationBlock, uint128 reservedTokenAmountForLP, address recipient, address positionRecipient, (uint24 fee, int24 tickSpacing, address hook) poolParameters, bytes positionDefinitions, bytes lpAllocationSchedule)";
const CREATED = parseAbi([`event InitializerCreated(address indexed initializer, ${MIGRATOR_PARAMS} migrationParams)`]);

type RawLog = { address: Address; topics: Hex[]; data: Hex; blockNumber: Hex; transactionHash: Hex; logIndex: Hex };
export type StoredLog = { address: string; topics: string[]; data: string; blockNumber: string; transactionHash: string; logIndex: string };

/** Most blocks read per tick, so a long pause (or the first backfill) catches up in steps. */
const STEP = 2_000n;

export class LaunchpadIndex {
  private store: Store;
  private rpc: RpcPool;
  private log: (l: string) => void;
  private busy = false;

  constructor(store: Store, rpc: RpcPool, log: (l: string) => void = console.log) {
    this.store = store;
    this.rpc = rpc;
    this.log = log;
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS lp_logs (
        address TEXT NOT NULL, topic0 TEXT, topic1 TEXT, topic2 TEXT, topic3 TEXT, data TEXT NOT NULL,
        block INTEGER NOT NULL, tx TEXT NOT NULL, log_index INTEGER NOT NULL,
        PRIMARY KEY (tx, log_index)
      );
      CREATE INDEX IF NOT EXISTS lp_logs_addr ON lp_logs(address, topic0, block);
      CREATE TABLE IF NOT EXISTS lp_auctions (auction TEXT PRIMARY KEY, from_block INTEGER NOT NULL);
    `);
  }

  /** The last block whose logs are all stored. */
  get upTo(): bigint {
    const c = this.store.getMeta("lp_cursor");
    return c === undefined ? LAUNCHPAD.fromBlock - 1n : BigInt(c);
  }

  /** HEXTRACE Launch sales: auctions whose pool step sends the LP to our FeeSplitter. */
  auctions(): string[] {
    return (this.store.db.prepare("SELECT auction FROM lp_auctions").all() as { auction: string }[]).map((r) => r.auction);
  }

  /** True when this contract's logs are kept here (so a reader can trust an empty answer). */
  covers(address: string): boolean {
    const a = address.toLowerCase();
    return STATIC.includes(a) || this.auctions().includes(a);
  }

  /** Reads the next blocks up to `head`. Called on every engine tick; does nothing while a read is running. */
  async tick(head: bigint | undefined) {
    if (this.busy || head === undefined) return;
    this.busy = true;
    try {
      const from = this.upTo + 1n;
      if (from > head) return;
      const to = from + STEP - 1n < head ? from + STEP - 1n : head;
      const found = await this.read({ address: [...STATIC, ...this.auctions()], topics: [] }, from, to);
      // A sale created in this stretch may already have bids in it: read those blocks again for the new auctions.
      const fresh = this.discover(found);
      if (fresh.length) {
        this.save(await this.read({ address: fresh, topics: [] }, from, to));
        this.log(`launchpad: ${fresh.length} new HEXTRACE Launch sale${fresh.length > 1 ? "s" : ""}`);
      }
      this.store.setMeta("lp_cursor", to.toString());
      if (to < head && head - to > 100n) this.log(`launchpad: indexed to block ${to} (${head - to} behind)`);
    } catch (e) {
      this.log(`launchpad: ${(e as Error).message.slice(0, 200)}`);
    } finally {
      this.busy = false;
    }
  }

  private async read(filter: LogFilter, from: bigint, to: bigint): Promise<RawLog[]> {
    const logs = await getLogs<RawLog>(this.rpc, filter, from, to, [100n, 10n]);
    this.save(logs);
    return logs;
  }

  private save(logs: RawLog[]) {
    const ins = this.store.db.prepare(
      "INSERT OR IGNORE INTO lp_logs (address, topic0, topic1, topic2, topic3, data, block, tx, log_index) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const l of logs)
      ins.run(
        l.address.toLowerCase(),
        l.topics[0]?.toLowerCase() ?? null,
        l.topics[1]?.toLowerCase() ?? null,
        l.topics[2]?.toLowerCase() ?? null,
        l.topics[3]?.toLowerCase() ?? null,
        l.data,
        Number(BigInt(l.blockNumber)),
        l.transactionHash.toLowerCase(),
        Number(BigInt(l.logIndex)),
      );
  }

  /** New HEXTRACE Launch sales among these logs (LBPStrategy registered them with the LP going to our FeeSplitter). */
  private discover(logs: RawLog[]): string[] {
    const known = new Set(this.auctions());
    const out: string[] = [];
    for (const l of logs) {
      if (l.address.toLowerCase() !== LAUNCHPAD.lbpStrategy.toLowerCase()) continue;
      try {
        const d = decodeEventLog({ abi: CREATED, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
        const a = getAddress(d.args.initializer).toLowerCase();
        if (d.args.migrationParams.positionRecipient.toLowerCase() !== LAUNCHPAD.feeSplitter.toLowerCase() || known.has(a)) continue;
        this.store.db.prepare("INSERT OR IGNORE INTO lp_auctions (auction, from_block) VALUES (?, ?)").run(a, Number(BigInt(l.blockNumber)));
        known.add(a);
        out.push(a);
      } catch {
        // Another LBPStrategy event: nothing to do.
      }
    }
    return out;
  }

  /** Stored logs of one contract, optionally filtered by topics (null = any), from a block on, oldest first. */
  logs(address: string, topics: (string | null)[], fromBlock = 0n, toBlock?: bigint): StoredLog[] {
    const where = ["address = ?", "block >= ?"];
    const args: (string | number)[] = [address.toLowerCase(), Number(fromBlock)];
    if (toBlock !== undefined) {
      where.push("block <= ?");
      args.push(Number(toBlock));
    }
    topics.slice(0, 4).forEach((t, i) => {
      if (t) {
        where.push(`topic${i} = ?`);
        args.push(t.toLowerCase());
      }
    });
    const rows = this.store.db
      .prepare(`SELECT * FROM lp_logs WHERE ${where.join(" AND ")} ORDER BY block, log_index LIMIT 20000`)
      .all(...args) as { address: string; topic0: string | null; topic1: string | null; topic2: string | null; topic3: string | null; data: string; block: number; tx: string; log_index: number }[];
    return rows.map((r) => ({
      address: r.address,
      topics: [r.topic0, r.topic1, r.topic2, r.topic3].filter((t): t is string => t !== null),
      data: r.data,
      blockNumber: `0x${r.block.toString(16)}`,
      transactionHash: r.tx,
      logIndex: `0x${r.log_index.toString(16)}`,
    }));
  }
}
