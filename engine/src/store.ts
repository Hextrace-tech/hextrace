import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { tally } from "./report.ts";
import { type Launch, type Report, toJson } from "./types.ts";

/** A launch's id in URLs and in the database: launch block and log index, e.g. "26650627-142". */
export const launchId = (l: Pick<Launch, "block" | "logIndex">) => `${l.block}-${l.logIndex}`;

export type LaunchRow = {
  id: string;
  block: number;
  tx: string;
  protocol: string;
  token: string | null;
  quote: string | null;
  pool: string | null;
  pool_id: string | null;
  symbol: string | null;
  first_seen: string;
  launch_json: string;
  checks: number;
  next_check_block: number | null;
  report_block: number | null;
  read: number | null;
  unknown: number | null;
  revert: number | null;
  summary_json: string | null;
};

export type ChatRow = { chat_id: string; kind: string; wallet: string | null; daily: number; fees_seen: string | null; created_at: string };

export type ReportRow = { id: number; launch_id: string; pin_block: number; pin_hash: string; created_at: string; report_json: string; read: number; unknown: number; revert: number };

/** Revives bigint fields that JSON stored as strings, for the few places that need numbers back. */
export function reviveLaunch(json: string): Launch {
  const l = JSON.parse(json);
  return { ...l, block: BigInt(l.block), ...(l.auctionAmount !== undefined ? { auctionAmount: BigInt(l.auctionAmount) } : {}) };
}

/**
 * The indexer's memory: launches, every report ever made for them (so changes can be shown), Telegram watches
 * and sent alerts. One SQLite file, built into Node; nothing to install.
 */
export class Store {
  readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS launches (
        id TEXT PRIMARY KEY,
        block INTEGER NOT NULL,
        tx TEXT NOT NULL,
        protocol TEXT NOT NULL,
        token TEXT,
        quote TEXT,
        pool TEXT,
        pool_id TEXT,
        symbol TEXT,
        first_seen TEXT NOT NULL,
        launch_json TEXT NOT NULL,
        checks INTEGER NOT NULL DEFAULT 0,
        next_check_block INTEGER,
        report_block INTEGER,
        read INTEGER, unknown INTEGER, revert INTEGER,
        summary_json TEXT
      );
      CREATE INDEX IF NOT EXISTS launches_block ON launches(block DESC);
      CREATE INDEX IF NOT EXISTS launches_token ON launches(token);
      CREATE INDEX IF NOT EXISTS launches_tx ON launches(tx);
      CREATE INDEX IF NOT EXISTS launches_pool_id ON launches(pool_id);
      CREATE INDEX IF NOT EXISTS launches_due ON launches(next_check_block);
      CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        launch_id TEXT NOT NULL,
        pin_block INTEGER NOT NULL,
        pin_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        report_json TEXT NOT NULL,
        read INTEGER NOT NULL, unknown INTEGER NOT NULL, revert INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS reports_launch ON reports(launch_id, pin_block DESC);
      CREATE TABLE IF NOT EXISTS watches (chat_id TEXT NOT NULL, launch_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (chat_id, launch_id));
      CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, launch_id TEXT NOT NULL, chat_id TEXT NOT NULL, text TEXT NOT NULL, sent_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS alerts_launch ON alerts(launch_id, sent_at DESC);
      CREATE TABLE IF NOT EXISTS chats (
        chat_id TEXT PRIMARY KEY,
        kind TEXT NOT NULL DEFAULT 'private',
        wallet TEXT,
        daily INTEGER NOT NULL DEFAULT 0,
        fees_seen TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sale_events (launch_id TEXT NOT NULL, event TEXT NOT NULL, sent_at TEXT NOT NULL, PRIMARY KEY (launch_id, event));
    `);
  }

  getMeta(key: string): string | undefined {
    const r = this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
    return r?.value;
  }
  setMeta(key: string, value: string) {
    this.db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
  }

  /** Adds a launch if it is new. Returns true when it was new. `firstCheck` is the block its first report is due. */
  addLaunch(l: Launch, firstCheck: bigint): boolean {
    const r = this.db
      .prepare(
        `INSERT OR IGNORE INTO launches (id, block, tx, protocol, token, quote, pool, pool_id, first_seen, launch_json, next_check_block)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        launchId(l),
        Number(l.block),
        l.txHash,
        l.protocol,
        l.token,
        l.quote,
        l.pool ?? null,
        l.poolId ?? null,
        new Date().toISOString(),
        toJson(l, 0),
        Number(firstCheck),
      );
    return Number(r.changes) > 0;
  }

  /** Stores a report and moves the launch's next check to `nextCheck` (null = no more scheduled checks). */
  saveReport(id: string, report: Report, nextCheck: bigint | null, summary: unknown) {
    const t = tally(report);
    const symbol = report.facts["token.symbol"]?.state === "read" ? String(report.facts["token.symbol"].value) : null;
    this.db
      .prepare(
        `INSERT INTO reports (launch_id, pin_block, pin_hash, created_at, report_json, read, unknown, revert) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, Number(report.pin.number), report.pin.hash, report.generatedAt, toJson(report, 0), t.read, t.unknown, t.revert);
    this.db
      .prepare(
        `UPDATE launches SET checks = checks + 1, next_check_block = ?, report_block = ?, read = ?, unknown = ?, revert = ?,
           summary_json = ?, symbol = COALESCE(?, symbol) WHERE id = ?`,
      )
      .run(nextCheck === null ? null : Number(nextCheck), Number(report.pin.number), t.read, t.unknown, t.revert, toJson(summary, 0), symbol, id);
  }

  /** Launches whose next check is due at or before `head`, newest first. */
  due(head: bigint, limit = 5): LaunchRow[] {
    return this.db
      .prepare("SELECT * FROM launches WHERE next_check_block IS NOT NULL AND next_check_block <= ? ORDER BY block DESC LIMIT ?")
      .all(Number(head), limit) as LaunchRow[];
  }

  dueCount(head: bigint): number {
    const r = this.db.prepare("SELECT COUNT(*) AS n FROM launches WHERE next_check_block IS NOT NULL AND next_check_block <= ?").get(Number(head)) as { n: number };
    return r.n;
  }

  reschedule(id: string, nextCheck: bigint | null) {
    this.db.prepare("UPDATE launches SET next_check_block = ? WHERE id = ?").run(nextCheck === null ? null : Number(nextCheck), id);
  }

  /** Launches since a block: all of them, and those with an identified token. */
  countSince(block: number): { all: number; tokens: number } {
    const r = this.db
      .prepare("SELECT COUNT(*) AS a, SUM(CASE WHEN token IS NOT NULL THEN 1 ELSE 0 END) AS t FROM launches WHERE block > ?")
      .get(block) as { a: number; t: number | null };
    return { all: r.a, tokens: r.t ?? 0 };
  }

  list(limit = 50, beforeBlock?: number): LaunchRow[] {
    if (beforeBlock !== undefined)
      return this.db.prepare("SELECT * FROM launches WHERE block < ? ORDER BY block DESC, id DESC LIMIT ?").all(beforeBlock, limit) as LaunchRow[];
    return this.db.prepare("SELECT * FROM launches ORDER BY block DESC, id DESC LIMIT ?").all(limit) as LaunchRow[];
  }

  get(id: string): LaunchRow | undefined {
    return this.db.prepare("SELECT * FROM launches WHERE id = ?").get(id) as LaunchRow | undefined;
  }

  /** Finds launches by launch tx hash, token address or v4 pool id (newest first). */
  find(q: string): LaunchRow[] {
    const v = q.trim().toLowerCase();
    return this.db
      .prepare("SELECT * FROM launches WHERE lower(tx) = ? OR lower(token) = ? OR lower(pool_id) = ? OR lower(pool) = ? ORDER BY block DESC LIMIT 20")
      .all(v, v, v, v) as LaunchRow[];
  }

  reports(id: string): ReportRow[] {
    return this.db.prepare("SELECT * FROM reports WHERE launch_id = ? ORDER BY pin_block DESC, id DESC").all(id) as ReportRow[];
  }

  latestReport(id: string): ReportRow | undefined {
    return this.db.prepare("SELECT * FROM reports WHERE launch_id = ? ORDER BY pin_block DESC, id DESC LIMIT 1").get(id) as ReportRow | undefined;
  }

  watch(chatId: string, id: string) {
    this.db.prepare("INSERT OR IGNORE INTO watches (chat_id, launch_id, created_at) VALUES (?, ?, ?)").run(chatId, id, new Date().toISOString());
  }
  unwatch(chatId: string, id: string): boolean {
    return Number(this.db.prepare("DELETE FROM watches WHERE chat_id = ? AND launch_id = ?").run(chatId, id).changes) > 0;
  }
  unwatchAll(chatId: string): number {
    return Number(this.db.prepare("DELETE FROM watches WHERE chat_id = ?").run(chatId).changes);
  }
  watchesOf(chatId: string): string[] {
    return (this.db.prepare("SELECT launch_id FROM watches WHERE chat_id = ? ORDER BY created_at").all(chatId) as { launch_id: string }[]).map((r) => r.launch_id);
  }
  watchers(id: string): string[] {
    return (this.db.prepare("SELECT chat_id FROM watches WHERE launch_id = ?").all(id) as { chat_id: string }[]).map((r) => r.chat_id);
  }
  watchedLaunches(): string[] {
    return (this.db.prepare("SELECT DISTINCT launch_id FROM watches").all() as { launch_id: string }[]).map((r) => r.launch_id);
  }
  logAlert(id: string, chatId: string, text: string) {
    this.db.prepare("INSERT INTO alerts (launch_id, chat_id, text, sent_at) VALUES (?, ?, ?, ?)").run(id, chatId, text, new Date().toISOString());
  }

  /** When the newest alert for a launch went out (any chat), or undefined. */
  lastAlertAt(id: string): number | undefined {
    const r = this.db.prepare("SELECT sent_at FROM alerts WHERE launch_id = ? ORDER BY sent_at DESC LIMIT 1").get(id) as { sent_at: string } | undefined;
    return r ? Date.parse(r.sent_at) : undefined;
  }

  /** Every watch with its start time, oldest first (watches end on their own after a while). */
  allWatches(): { chat_id: string; launch_id: string; created_at: string }[] {
    return this.db.prepare("SELECT chat_id, launch_id, created_at FROM watches ORDER BY created_at").all() as {
      chat_id: string;
      launch_id: string;
      created_at: string;
    }[];
  }

  report(rowId: number): ReportRow | undefined {
    return this.db.prepare("SELECT * FROM reports WHERE id = ?").get(rowId) as ReportRow | undefined;
  }

  /** Launches found after a block, newest first (the daily digest). */
  since(block: number, limit = 3000): LaunchRow[] {
    return this.db.prepare("SELECT * FROM launches WHERE block > ? ORDER BY block DESC LIMIT ?").all(block, limit) as LaunchRow[];
  }

  // ---------- chats: what a chat chose (a wallet address to follow, the daily digest) ----------

  chat(chatId: string): ChatRow | undefined {
    return this.db.prepare("SELECT * FROM chats WHERE chat_id = ?").get(chatId) as ChatRow | undefined;
  }
  /** Records a chat the first time it talks to the bot, and keeps its kind (private, group, supergroup) current. */
  touchChat(chatId: string, kind: string) {
    this.db
      .prepare("INSERT INTO chats (chat_id, kind, created_at) VALUES (?, ?, ?) ON CONFLICT(chat_id) DO UPDATE SET kind = excluded.kind")
      .run(chatId, kind, new Date().toISOString());
  }
  setWallet(chatId: string, wallet: string | null) {
    this.db.prepare("UPDATE chats SET wallet = ?, fees_seen = NULL WHERE chat_id = ?").run(wallet, chatId);
  }
  setDaily(chatId: string, on: boolean) {
    this.db.prepare("UPDATE chats SET daily = ? WHERE chat_id = ?").run(on ? 1 : 0, chatId);
  }
  setFeesSeen(chatId: string, wei: string) {
    this.db.prepare("UPDATE chats SET fees_seen = ? WHERE chat_id = ?").run(wei, chatId);
  }
  dailyChats(): string[] {
    return (this.db.prepare("SELECT chat_id FROM chats WHERE daily = 1").all() as { chat_id: string }[]).map((r) => r.chat_id);
  }
  walletChats(): ChatRow[] {
    return this.db.prepare("SELECT * FROM chats WHERE wallet IS NOT NULL").all() as ChatRow[];
  }

  // ---------- sale phases already announced (each one once per launch) ----------

  saleEvents(id: string): Set<string> {
    return new Set((this.db.prepare("SELECT event FROM sale_events WHERE launch_id = ?").all(id) as { event: string }[]).map((r) => r.event));
  }
  markSaleEvent(id: string, event: string) {
    this.db.prepare("INSERT OR IGNORE INTO sale_events (launch_id, event, sent_at) VALUES (?, ?, ?)").run(id, event, new Date().toISOString());
  }

  counts() {
    const one = (sql: string) => (this.db.prepare(sql).get() as { n: number }).n;
    return {
      launches: one("SELECT COUNT(*) AS n FROM launches"),
      reports: one("SELECT COUNT(*) AS n FROM reports"),
      watches: one("SELECT COUNT(*) AS n FROM watches"),
      alerts: one("SELECT COUNT(*) AS n FROM alerts"),
    };
  }

  close() {
    this.db.close();
  }
}
