import type { PoolState } from "./pool.ts";
import type { ProxySlots } from "./proxy.ts";
import type { RoundTrip, RoundTripRevert } from "./simulate.ts";
import type { Fact, Report } from "./types.ts";

// Changes between two reports of the same launch that are worth a Telegram message. Each one is a plain fact
// ("X was A, is now B, at block N"), never a judgement.

const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;
const fee = (raw: number) => `${(raw / 10_000).toFixed(2)}%`;
const big = (v: unknown) => (v === undefined || v === null ? undefined : BigInt(v as string | bigint));

export function changes(before: Report, after: Report): string[] {
  const out: string[] = [];
  const a = before.facts;
  const b = after.facts;
  const at = `at block ${Number(after.pin.number).toLocaleString("en-US")}`;

  // Pool liquidity and fee
  const pa = a["pool.state"];
  const pb = b["pool.state"];
  if (pa?.state === "read" && pb?.state === "read") {
    const la = big((pa.value as PoolState).activeLiquidity)!;
    const lb = big((pb.value as PoolState).activeLiquidity)!;
    if (la > 0n && lb === 0n) out.push(`Active liquidity fell to 0 ${at}.`);
    else if (la > 0n && lb * 2n < la) out.push(`Active liquidity fell by ${Number(((la - lb) * 100n) / la)}% ${at}.`);
    const fa = (pa.value as PoolState).lpFeeNow;
    const fb = (pb.value as PoolState).lpFeeNow;
    // Dynamic-fee hooks move the fee all the time; only a move of a full percentage point is worth a message.
    if (fa !== undefined && fb !== undefined && Math.abs(fb - fa) >= 10_000) out.push(`LP fee changed from ${fee(fa)} to ${fee(fb)} ${at}.`);
  }

  // Proxy implementation (token and hook)
  for (const k of ["token.proxy", "hook.proxy"] as const) {
    const ia = a[k]?.state === "read" ? (a[k].value as ProxySlots).implementation : undefined;
    const ib = b[k]?.state === "read" ? (b[k].value as ProxySlots).implementation : undefined;
    const who = k === "token.proxy" ? "Token" : "Hook";
    if (ib && ia && ia.toLowerCase() !== ib.toLowerCase()) out.push(`${who} proxy implementation changed from ${short(ia)} to ${short(ib)} ${at}.`);
    else if (ib && !ia && a[k]?.state === "unknown" && b[k]?.state === "read") out.push(`${who} proxy implementation slot is now set to ${short(ib)} ${at}.`);
  }

  // Owner
  const oa = a["token.owner"];
  const ob = b["token.owner"];
  if (oa?.state === "read" && ob?.state === "read" && String(oa.value).toLowerCase() !== String(ob.value).toLowerCase())
    out.push(`owner() changed from ${short(String(oa.value))} to ${short(String(ob.value))} ${at}.`);

  // Supply
  const sa = a["token.totalSupply"];
  const sb = b["token.totalSupply"];
  const dec = b["token.decimals"]?.state === "read" ? Number(b["token.decimals"].value) : 0;
  // Mintable or rebasing tokens move their supply every few blocks; a message needs a move of 1% or more.
  if (sa?.state === "read" && sb?.state === "read") {
    const va = big(sa.value)!;
    const vb = big(sb.value)!;
    const moved = va === 0n ? (vb === 0n ? 0 : 10_000) : Number(((vb > va ? vb - va : va - vb) * 10_000n) / va);
    if (moved >= 100) out.push(`Total supply changed by ${vb > va ? "+" : "-"}${pct(moved)}, from ${tokens(va, dec)} to ${tokens(vb, dec)} ${at}.`);
  }

  // Simulated sell
  const ra = a["sell.n+0"];
  const rb = b["sell.n+0"];
  if (ra && rb) {
    if (ra.state === "read" && rb.state === "revert")
      out.push(`The simulated sell now reverts at the ${(rb.value as RoundTripRevert).step} step (${(rb.value as RoundTripRevert).reason}) ${at}.`);
    else if (ra.state === "revert" && rb.state === "read") out.push(`The simulated round trip works again ${at}.`);
    else if (ra.state === "read" && rb.state === "read") {
      const da = (ra.value as RoundTrip).lossBps;
      const db = (rb.value as RoundTrip).lossBps;
      if (Math.abs(db - da) >= 500) out.push(`Round-trip loss moved from ${pct(da)} to ${pct(db)} ${at}.`);
    }
  }
  return out;
}

/** Changes that go out at once; the others wait for the one-message-per-hour limit. */
export const isCritical = (line: string) => /fell to 0|now reverts|works again|owner\(\) changed|proxy implementation/.test(line);

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Base units as whole tokens with up to 2 decimals and thousands separators. */
function tokens(v: bigint, dec: number) {
  if (!dec) return v.toLocaleString("en-US");
  const base = 10n ** BigInt(dec);
  const frac = (v % base).toString().padStart(dec, "0").slice(0, 2).replace(/0+$/, "");
  return `${(v / base).toLocaleString("en-US")}${frac ? `.${frac}` : ""}`;
}

/** True when a fact is worth showing as changed on the report page (same rules, without words). */
export const changed = (x?: Fact, y?: Fact) => JSON.stringify(x?.value ?? x?.state) !== JSON.stringify(y?.value ?? y?.state);
