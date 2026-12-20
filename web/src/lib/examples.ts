"use client";

import { useEffect, useState } from "react";
import type { LaunchRow } from "./engine";

export type Examples = {
  rows: LaunchRow[];
  head: string | null;
  /** A recent ETH launch whose round trip was read. */
  sell?: LaunchRow;
  /** A recent v4 launch with a hook. */
  hook?: LaunchRow;
  /** The launch with the largest share bought in its first three blocks. */
  buyers?: LaunchRow;
  /** The best launch to show as the hero report: ETH pair, sell read, a hook if possible. */
  showcase?: LaunchRow;
};

const ethQuote = (r: LaunchRow) =>
  ["0x0000000000000000000000000000000000000000", "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2"].includes((r.quote ?? "").toLowerCase());

export function pickExamples(rows: LaunchRow[], head: string | null): Examples {
  const done = rows.filter((r) => r.checks > 0 && r.summary);
  const sell = done.find((r) => ethQuote(r) && r.summary!.sell.state === "read");
  const hook = done.find((r) => r.summary!.hook);
  const buyers = [...done].filter((r) => (r.summary!.firstBlocks.shareBps ?? 0) > 0).sort((a, b) => (b.summary!.firstBlocks.shareBps ?? 0) - (a.summary!.firstBlocks.shareBps ?? 0))[0];
  const showcase =
    done.find((r) => ethQuote(r) && r.summary!.sell.state === "read" && r.summary!.hook && r.summary!.funding?.state === "read") ??
    done.find((r) => ethQuote(r) && r.summary!.sell.state === "read" && r.summary!.hook) ??
    sell;
  return { rows, head, sell, hook, buyers, showcase };
}

/** Recent launches from the local engine, or null while loading / when the engine is not running. */
export function useExamples(limit = 120): Examples | null {
  const [ex, setEx] = useState<Examples | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/hx/launches?limit=${limit}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { launches: LaunchRow[]; head: string | null } | null) => {
        if (alive && b) setEx(pickExamples(b.launches, b.head));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [limit]);
  return ex;
}
