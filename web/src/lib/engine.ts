// Types and helpers for the HEXTRACE engine API. Numbers that can exceed 2^53 arrive as decimal strings.

export type FactState = "read" | "unknown" | "revert";
export type Fact<T = unknown> = { state: FactState; value?: T; note?: string; source?: string };

export type SellBrief = { state: FactState; lossBps?: number; step?: string; reason?: string; others?: number };
export type Summary = {
  symbol?: string;
  logo?: string;
  name?: string;
  sell: SellBrief;
  sellLater: SellBrief;
  liquidity: { state: FactState; active?: string; quoteReserve?: string; lpFeeNow?: number };
  firstBlocks: { state: FactState; wallets?: number; shareBps?: number };
  hook?: { flags: number; set: number; returnsDelta: number };
  fee?: { kind: "dynamic" | "static" | "invalid"; raw: number; percent?: number };
  funding?: { state: FactState; stoppedAt?: string | null; hops?: number };
};

export type LaunchRow = {
  id: string;
  block: number;
  tx: string;
  protocol: "uniswap-v2" | "uniswap-v3" | "uniswap-v4" | "uniswap-cca";
  token: string | null;
  quote: string | null;
  pool: string | null;
  poolId: string | null;
  symbol: string | null;
  firstSeen: string;
  checks: number;
  reportBlock: number | null;
  nextCheckBlock: number | null;
  tally: { read: number; unknown: number; revert: number } | null;
  summary: Summary | null;
};

export type Report = {
  version: 1;
  launch: {
    protocol: LaunchRow["protocol"];
    block: string;
    txHash: string;
    token: string | null;
    quote: string | null;
    pool?: string;
    poolId?: string;
    key?: { currency0: string; currency1: string; fee: number; tickSpacing: number; hooks: string };
    fee?: number;
    auction?: string;
  };
  pin: { number: string; hash: string; timestamp: string };
  facts: Record<string, Fact>;
  generatedAt: string;
};

export type LaunchDetail = {
  launch: LaunchRow;
  report: Report | null;
  previous: Report | null;
  history: { pinBlock: number; pinHash: string; createdAt: string; read: number; unknown: number; revert: number }[];
  watchers: number;
};

export type EngineStatus = {
  indexer: { head: string | null; cursor: string | null; due: number | null; checking: string | null; lastTickAt: string | null; lastError: string | null };
  counts: { launches: number; reports: number; watches: number; alerts: number };
  rpcs: string[];
  telegram: { enabled: boolean; username: string | null };
  etherscan: boolean;
};

const ENGINE = process.env.HEXTRACE_API ?? "http://127.0.0.1:4700";

/** Server-side read from the engine. Returns null when the engine is not running, so pages can say so. */
export async function engine<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${ENGINE}/api/${path}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// ---------- formatting ----------

export const short = (a?: string | null, head = 6, tail = 4) => (a ? `${a.slice(0, head)}…${a.slice(-tail)}` : "—");

export const pct = (bps?: number) => (bps === undefined ? "—" : `${(bps / 100).toFixed(2)}%`);

/** Formats a decimal string of base units with `decimals`, keeping up to `places` significant decimals. */
export function units(raw?: string | number | null, decimals = 18, places = 4): string {
  if (raw === undefined || raw === null) return "—";
  const v = BigInt(raw);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = abs % base;
  let f = frac.toString().padStart(decimals, "0").replace(/0+$/, "");
  if (whole > 0n) f = f.slice(0, places);
  else {
    const lead = f.match(/^0*/)?.[0].length ?? 0;
    f = f.slice(0, lead + places);
  }
  const w = whole.toLocaleString("en-US");
  return `${neg ? "-" : ""}${w}${f ? `.${f}` : ""}`;
}

export const eth = (wei?: string | number | null) => (wei === undefined || wei === null ? "—" : `${units(wei, 18, 4)} ETH`);

export const QUOTE_NAMES: Record<string, string> = {
  "0x0000000000000000000000000000000000000000": "ETH",
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": "WETH",
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": "USDC",
  "0xdac17f958d2ee523a2206206994597c13d831ec7": "USDT",
  "0x6b175474e89094c44da98b954eedeac495271d0f": "DAI",
};
export const quoteName = (q?: string | null) => (q ? (QUOTE_NAMES[q.toLowerCase()] ?? "?") : "—");

export const PROTOCOL: Record<LaunchRow["protocol"], string> = {
  "uniswap-v2": "Uniswap v2",
  "uniswap-v3": "Uniswap v3",
  "uniswap-v4": "Uniswap v4",
  "uniswap-cca": "Uniswap CCA",
};

/** Seconds ago from block distance (12 s per block on Ethereum). */
export function ago(block: number, head?: string | number | null) {
  if (!head) return "";
  const s = Math.max(0, (Number(head) - block) * 12);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export const etherscan = (kind: "address" | "tx" | "block", v: string) => `https://etherscan.io/${kind}/${v}`;
