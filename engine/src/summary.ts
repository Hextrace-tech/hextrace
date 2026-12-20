import type { FeeField, HookFlags } from "./hooks.ts";
import type { FirstBuyers } from "./market.ts";
import type { PoolState } from "./pool.ts";
import type { RoundTrip, RoundTripRevert } from "./simulate.ts";
import type { Fact, Report } from "./types.ts";

export type SellBrief = { state: Fact["state"]; lossBps?: number; step?: string; reason?: string; others?: number };

/** The handful of facts a list row shows. Everything else stays in the full report. */
export type Summary = {
  symbol?: string;
  /** Real logo URL when one was found (token contract, DexScreener or Trust Wallet). */
  logo?: string;
  name?: string;
  sell: SellBrief;
  sellLater: SellBrief;
  liquidity: { state: Fact["state"]; active?: string; quoteReserve?: string; lpFeeNow?: number };
  firstBlocks: { state: Fact["state"]; wallets?: number; shareBps?: number };
  hook?: { flags: number; set: number; returnsDelta: number };
  fee?: FeeField;
  funding?: { state: Fact["state"]; stoppedAt?: string | null; hops?: number };
};

const sell = (f: Fact | undefined): SellBrief => {
  if (!f) return { state: "unknown" };
  if (f.state === "read") {
    const v = f.value as RoundTrip;
    return { state: "read", lossBps: v.lossBps, others: v.otherRecipients.length };
  }
  if (f.state === "revert") {
    const v = f.value as RoundTripRevert;
    return { state: "revert", step: v.step, reason: v.reason };
  }
  return { state: "unknown", reason: f.note };
};

export function summarize(r: Report): Summary {
  const f = r.facts;
  const str = (k: string) => (f[k]?.state === "read" ? String(f[k].value) : undefined);
  const pool = f["pool.state"];
  const buyers = f["buyers.first3"];
  const hook = f["hook.flags"];
  const funding = f["funding.trail"];
  const logo = f["token.logo"]?.state === "read" ? (f["token.logo"].value as { url: string }).url : undefined;
  return {
    symbol: str("token.symbol"),
    ...(logo ? { logo } : {}),
    name: str("token.name"),
    sell: sell(f["sell.n+0"]),
    sellLater: sell(f["sell.n+20"]),
    liquidity:
      pool?.state === "read"
        ? {
            state: "read",
            active: String((pool.value as PoolState).activeLiquidity),
            quoteReserve: (pool.value as PoolState).quoteReserve?.toString(),
            lpFeeNow: (pool.value as PoolState).lpFeeNow,
          }
        : { state: pool?.state ?? "unknown" },
    firstBlocks:
      buyers?.state === "read"
        ? { state: "read", wallets: (buyers.value as FirstBuyers).wallets.length, shareBps: (buyers.value as FirstBuyers).totalShareBps }
        : { state: buyers?.state ?? "unknown" },
    ...(hook?.state === "read"
      ? {
          hook: {
            flags: (hook.value as HookFlags).bits,
            set: (hook.value as HookFlags).set.length,
            returnsDelta: (hook.value as HookFlags).returnsDelta.length,
          },
        }
      : {}),
    ...(f["pool.fee"]?.state === "read" ? { fee: f["pool.fee"].value as FeeField } : {}),
    ...(funding
      ? {
          funding:
            funding.state === "read"
              ? {
                  state: "read",
                  stoppedAt: (funding.value as { stoppedAt: string | null }).stoppedAt,
                  hops: (funding.value as { hops: unknown[] }).hops.length,
                }
              : { state: funding.state },
        }
      : {}),
  };
}
