// The proof card: the handful of facts from a launch's latest report that fit on one shareable card, in the same words
// as the report page. It states readings, not a verdict; every card names the block its facts were read at.
import { type Fact, type LaunchDetail, PROTOCOL, eth, pct, quoteName } from "./engine";

export type ProofTone = "sea" | "gold" | "ember" | "mist" | "plain";
export type ProofRow = { k: string; v: string; sub: string; tone: ProofTone };
export type Proof = {
  id: string;
  symbol: string;
  name?: string;
  logo?: string;
  token: string | null;
  quote: string;
  protocol: string;
  launchBlock: number;
  pin: { block: string; hash: string; time: string };
  rows: ProofRow[];
};

type RoundTrip = { ethIn: string; lossBps: number };
type RoundTripRevert = { step: string; reason: string };
type Buyers = { wallets: unknown[]; totalShareBps: number };
type Trail = { hops: { label?: string; kind?: string }[]; stoppedAt: string | null };

const ZERO = /^0x0{40}$/i;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n: number, one: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : `${one}s`}`;
const lossTone = (bps: number): ProofTone => (bps <= 300 ? "sea" : bps < 1500 ? "gold" : "ember");

export const utc = (ts: string) =>
  `${new Date(Number(ts) * 1000).toLocaleString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} UTC`;

function trade(k: string, x: Fact | undefined, liqZero: boolean): ProofRow {
  if (x?.state === "read") {
    const v = x.value as RoundTrip;
    return { k, v: "Sold back", sub: `lost ${pct(v.lossBps)} of ${eth(v.ethIn)}`, tone: lossTone(v.lossBps) };
  }
  if (x?.state === "revert") {
    const v = x.value as RoundTripRevert;
    if (/no tokens arrived/.test(v.reason)) return { k, v: "No tokens", sub: liqZero ? "no liquidity at the current price" : "the buy returned no tokens", tone: "ember" };
    return { k, v: `${cap(v.step)} reverts`, sub: v.reason, tone: "ember" };
  }
  return { k, v: "Not tested", sub: x?.note ?? "not simulated yet", tone: "mist" };
}

/** null while the launch has no report yet. */
export function proofOf(d: LaunchDetail): Proof | null {
  const r = d.report;
  if (!r) return null;
  const row = d.launch;
  const f = r.facts;
  const pool = f["pool.state"]?.state === "read" ? (f["pool.state"].value as { activeLiquidity: string }) : null;
  const liqZero = pool?.activeLiquidity === "0";
  const isV4 = row.protocol === "uniswap-v4";
  const hook = row.summary?.hook;
  const hookAddr = f["hook.address"]?.state === "read" ? String(f["hook.address"].value ?? "") : "";
  const buyers = f["buyers.first3"]?.state === "read" ? (f["buyers.first3"].value as Buyers) : null;
  const fund = f["funding.trail"];
  const trail = fund?.state === "read" ? (fund.value as Trail) : null;
  const named = trail?.hops.find((h) => h.label);

  const rows: ProofRow[] = [
    trade("Test trade, 0.05 ETH", f["sell.n+0"], liqZero),
    f["sell.n+20"] ? trade("Same trade, 20 blocks later", f["sell.n+20"], liqZero) : { k: "Same trade, 20 blocks later", v: "Not run yet", sub: "runs 20 blocks after the first", tone: "mist" },
    !pool
      ? { k: "Liquidity at the current price", v: "Unknown", sub: f["pool.state"]?.note ?? "not read", tone: "mist" }
      : liqZero
        ? { k: "Liquidity at the current price", v: "None", sub: "a trade cannot fill right now", tone: "ember" }
        : { k: "Liquidity at the current price", v: "In range", sub: "the pool can fill a trade", tone: "sea" },
    buyers
      ? { k: "Bought in the first 3 blocks", v: pct(buyers.totalShareBps), sub: `of supply, by ${plural(buyers.wallets.length, "wallet")}`, tone: buyers.totalShareBps >= 2000 ? "gold" : "plain" }
      : { k: "Bought in the first 3 blocks", v: "Unknown", sub: f["buyers.first3"]?.note ?? "not read", tone: "mist" },
    !isV4
      ? { k: "Hooks", v: "None", sub: `${PROTOCOL[row.protocol]} pools have no hooks`, tone: "plain" }
      : hook && hookAddr && !ZERO.test(hookAddr)
        ? { k: "Hook permissions", v: `${hook.set} of 14`, sub: hook.returnsDelta ? `${hook.returnsDelta} can change amounts` : "none can change amounts", tone: hook.returnsDelta ? "gold" : "plain" }
        : { k: "Hook permissions", v: "No hook", sub: "plain Uniswap v4 pool", tone: "plain" },
    !trail
      ? { k: "Creator's ETH came from", v: "Unknown", sub: fund?.note ?? "not read", tone: "mist" }
      : named
        ? { k: "Creator's ETH came from", v: named.label!, sub: `named ${named.kind ?? "source"}, ${plural(trail.hops.indexOf(named) + 1, "hop")} back`, tone: "plain" }
        : { k: "Creator's ETH came from", v: "Unnamed wallets", sub: `no named source within ${plural(trail.hops.length, "hop")}`, tone: "plain" },
  ];

  return {
    id: row.id,
    symbol: row.summary?.symbol ?? row.symbol ?? "Unnamed",
    name: row.summary?.name,
    logo: row.summary?.logo,
    token: row.token,
    quote: quoteName(row.quote),
    protocol: PROTOCOL[row.protocol],
    launchBlock: row.block,
    pin: { block: r.pin.number, hash: r.pin.hash, time: utc(r.pin.timestamp) },
    rows,
  };
}
