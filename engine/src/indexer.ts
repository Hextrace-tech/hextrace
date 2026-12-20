import { changes } from "./diff.ts";
import { detectLaunches, launchesInTx } from "./detect.ts";
import type { Etherscan } from "./funding.ts";
import { inspect, pinBlock } from "./report.ts";
import type { RpcPool } from "./rpc.ts";
import { type LaunchRow, type Store, launchId, reviveLaunch } from "./store.ts";
import { summarize } from "./summary.ts";
import type { Hex } from "viem";
import type { Report } from "./types.ts";

export type IndexerOptions = {
  /** On a fresh database, start this many blocks behind the head (default 150, about 30 minutes). */
  backfill?: bigint;
  /** A launch gets its second report this many blocks after its first (default 20, about 4 minutes). */
  recheckAfter?: bigint;
  /** A watched launch is re-read every this many blocks (default 25, about 5 minutes). */
  watchEvery?: bigint;
  tickMs?: number;
  /** Most blocks scanned for new launches per tick, so a long pause catches up in steps. */
  maxBlocksPerTick?: bigint;
  /** Most reports made per tick. */
  checksPerTick?: number;
  etherscan?: Etherscan | null;
  /**
   * Called with plain-sentence changes for a watched launch, measured from the report the last alert was based on
   * (so small changes add up). Returns true when a message went out; that report then becomes the new base.
   */
  onChanges?: (id: string, lines: string[]) => Promise<boolean> | boolean;
  log?: (line: string) => void;
};

/**
 * Follows the chain block by block: finds new launches from the logs, writes a report for each one at once,
 * a second one a few minutes later, and keeps re-reading launches someone watches so changes can be sent.
 */
export class Indexer {
  head?: bigint;
  lastTickAt?: string;
  lastError?: string;
  checking?: string;
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  private o: Required<Omit<IndexerOptions, "etherscan" | "onChanges">> & Pick<IndexerOptions, "etherscan" | "onChanges">;
  private rpc: RpcPool;
  private store: Store;

  constructor(rpc: RpcPool, store: Store, opts: IndexerOptions = {}) {
    this.rpc = rpc;
    this.store = store;
    this.o = {
      backfill: opts.backfill ?? 150n,
      recheckAfter: opts.recheckAfter ?? 20n,
      watchEvery: opts.watchEvery ?? 25n,
      tickMs: opts.tickMs ?? 6_000,
      maxBlocksPerTick: opts.maxBlocksPerTick ?? 40n,
      checksPerTick: opts.checksPerTick ?? 2,
      etherscan: opts.etherscan,
      onChanges: opts.onChanges,
      log: opts.log ?? ((l) => console.log(l)),
    };
  }

  get cursor(): bigint | undefined {
    const c = this.store.getMeta("cursor");
    return c === undefined ? undefined : BigInt(c);
  }

  start() {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.o.tickMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const pin = await pinBlock(this.rpc);
      this.head = pin.number;
      let cursor = this.cursor ?? pin.number - this.o.backfill;
      if (cursor < pin.number) {
        const to = cursor + this.o.maxBlocksPerTick < pin.number ? cursor + this.o.maxBlocksPerTick : pin.number;
        const found = await detectLaunches(this.rpc, cursor + 1n, to);
        let added = 0;
        for (const l of found) if (this.store.addLaunch(l, l.block)) added++;
        cursor = to;
        this.store.setMeta("cursor", cursor.toString());
        if (added) this.o.log(`blocks to ${to}: ${added} new launch${added > 1 ? "es" : ""}`);
      }
      for (const row of this.store.due(pin.number, this.o.checksPerTick)) await this.check(row);
      this.lastError = undefined;
    } catch (e) {
      this.lastError = (e as Error).message.slice(0, 300);
      this.o.log(`tick error: ${this.lastError}`);
    } finally {
      this.lastTickAt = new Date().toISOString();
      this.busy = false;
    }
  }

  /** Writes a new report for one launch, schedules its next one, and reports changes to watchers. */
  async check(row: LaunchRow): Promise<Report> {
    this.checking = row.id;
    try {
      const launch = reviveLaunch(row.launch_json);
      const prevRow = this.store.latestReport(row.id);
      const prev = prevRow ? (JSON.parse(prevRow.report_json) as Report) : undefined;
      // The creator's funding cannot change, so once it has been read it is carried into later reports.
      // Until then (no key yet, Etherscan busy) every report tries again.
      // Same for the logo: once found it is kept; until then every report looks again (teams often add one later).
      const report = await inspect(this.rpc, launch, {
        etherscan: this.o.etherscan,
        skipFunding: prev?.facts["funding.trail"]?.state === "read",
        skipLogo: prev?.facts["token.logo"]?.state === "read",
      });
      if (prev?.facts["funding.trail"] && !report.facts["funding.trail"]) report.facts["funding.trail"] = prev.facts["funding.trail"];
      if (prev?.facts["token.logo"]?.state === "read" && report.facts["token.logo"] === undefined) report.facts["token.logo"] = prev.facts["token.logo"];

      const watched = this.store.watchers(row.id).length > 0;
      const head = this.head ?? report.pin.number;
      const next = watched ? head + this.o.watchEvery : row.checks === 0 ? head + this.o.recheckAfter : null;
      this.store.saveReport(row.id, report, next, summarize(report));

      if (prev && watched && this.o.onChanges) {
        const baseId = this.store.getMeta(`alertbase:${row.id}`);
        const baseRow = baseId ? this.store.report(Number(baseId)) : undefined;
        const base = baseRow ? (JSON.parse(baseRow.report_json) as Report) : prev;
        const lines = changes(base, report);
        if (lines.length && (await this.o.onChanges(row.id, lines))) this.store.setMeta(`alertbase:${row.id}`, String(this.store.latestReport(row.id)!.id));
      }
      return report;
    } finally {
      this.checking = undefined;
    }
  }

  /** Adds the launches created in a transaction (if new) and reports on them now. Returns their ids. */
  async addFromTx(tx: Hex): Promise<string[]> {
    const ls = await launchesInTx(this.rpc, tx);
    const ids: string[] = [];
    for (const l of ls) {
      const id = launchId(l);
      this.store.addLaunch(l, l.block);
      const row = this.store.get(id);
      if (row && row.checks === 0) await this.check(row);
      ids.push(id);
    }
    return ids;
  }

  /** Makes a launch due at the next tick (used when someone starts watching it). */
  bump(id: string) {
    if (this.head !== undefined) this.store.reschedule(id, this.head);
  }

  status() {
    return {
      head: this.head?.toString() ?? null,
      cursor: this.cursor?.toString() ?? null,
      due: this.head !== undefined ? this.store.dueCount(this.head) : null,
      checking: this.checking ?? null,
      lastTickAt: this.lastTickAt ?? null,
      lastError: this.lastError ?? null,
    };
  }
}
