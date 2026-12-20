"use client";

import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import type { Address, Hex, PublicClient } from "viem";
import { StateDot } from "@/components/Facts";
import { why } from "@/lib/launch/actions";
import { checkAuction, summarize, type CheckItem } from "@/lib/launch/checker";
import { DEPLOY, NETWORK, explorerTx, type Deployment } from "@/lib/launch/net";
import { blockRate } from "@/lib/launch/reads";
import { useToast } from "./Toast";

export function useClient(): PublicClient {
  return usePublicClient() as unknown as PublicClient;
}

/** Head block and block speed, refreshed every 10 s. */
export function useRate() {
  const c = useClient();
  return useQuery({ queryKey: ["rate"], queryFn: () => blockRate(c), refetchInterval: 10_000 });
}

/** A short coloured note: neutral, ok (sea), warn (gold) or fail (ember). */
export function Notice({ tone, children }: { tone?: "warn" | "fail" | "ok"; children: ReactNode }) {
  return (
    <div className={`hx-note tone-${tone ?? "plain"}`} role={tone === "fail" ? "alert" : undefined}>
      {children}
    </div>
  );
}

/** Shown when the HEXTRACE Launch contracts are not on this network yet. */
export function NeedsDeploy({ children }: { children: (d: Deployment) => ReactNode }) {
  if (!DEPLOY)
    return (
      <Notice tone="warn">
        <b>Not live yet.</b> The HEXTRACE Launch contracts are not deployed on {NETWORK === "mainnet" ? "Ethereum mainnet" : "the local fork"} yet.
        This page works once they are (one-time setup).
      </Notice>
    );
  return <>{children(DEPLOY)}</>;
}

/** A button that runs one transaction and says what is happening at each stage. */
export function TxButton({
  label,
  run,
  disabled,
  ghost,
  large,
  onDone,
  done,
}: {
  label: string;
  run: () => Promise<Hex>;
  disabled?: boolean;
  ghost?: boolean;
  large?: boolean;
  onDone?: () => void;
  /** The pop-up shown once the transaction is in a block. */
  done?: { title: string; body?: string };
}) {
  const c = useClient();
  const qc = useQueryClient();
  const toast = useToast();
  const [stage, setStage] = useState<"idle" | "sign" | "wait" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  const [hash, setHash] = useState<Hex>();

  async function go() {
    setStage("sign");
    setMsg("");
    try {
      const h = await run();
      setHash(h);
      setStage("wait");
      const r = await c.waitForTransactionReceipt({ hash: h });
      if (r.status !== "success") throw new Error("The transaction failed on chain.");
      setStage("done");
      toast({
        title: done?.title ?? "Transaction confirmed",
        body: done?.body ?? `${label}: included in block ${r.blockNumber.toLocaleString("en-US")}.`,
        link: NETWORK === "mainnet" ? { href: explorerTx(h), label: "View on Etherscan ↗" } : undefined,
      });
      await qc.invalidateQueries();
      onDone?.();
    } catch (e) {
      setStage("error");
      setMsg(why(e));
    }
  }

  const busy = stage === "sign" || stage === "wait";
  return (
    <div className="hx-tx">
      <button
        type="button"
        className={`btn ${ghost ? "btn-ghost" : "btn-gold"} ${large ? "" : "btn-sm"} hx-tx__btn`}
        onClick={go}
        disabled={disabled || busy}
        aria-busy={busy || undefined}
      >
        {busy && <span className="hx-spin" aria-hidden="true" />}
        {stage === "sign" ? "Confirm in your wallet…" : stage === "wait" ? "Waiting for the block…" : label}
      </button>
      {(stage === "done" || stage === "error" || hash) && (
        <p className={`hx-tx__msg mono ${stage === "done" ? "c-sea" : stage === "error" ? "c-ember" : "c-faint"}`} aria-live="polite">
          {stage === "done" && "Done. "}
          {stage === "error" && `${msg} `}
          {hash && NETWORK === "mainnet" && (
            <a href={explorerTx(hash)} target="_blank" rel="noopener noreferrer">
              tx ↗
            </a>
          )}
          {hash && NETWORK === "local" && <span>{hash.slice(0, 14)}…</span>}
        </p>
      )}
    </div>
  );
}

const STATE: Record<CheckItem["status"], "read" | "revert" | "unknown"> = { ok: "read", fail: "revert", unknown: "unknown" };
const WORD: Record<CheckItem["status"], string> = { ok: "pass", fail: "fail", unknown: "unknown" };

/** The read-only rule check for one auction, in the same row style as a HEXTRACE report. */
export function Checker({ d, auction }: { d: Deployment; auction: Address }) {
  const c = useClient();
  const rate = useRate();
  const q = useQuery({
    queryKey: ["check", auction],
    queryFn: () => checkAuction(c, d, auction, rate.data?.perSecond ?? 0),
    enabled: !!rate.data,
    staleTime: 60_000,
  });
  if (q.isLoading || !q.data) return <p className="hx-sub">Reading the launch rules from the chain…</p>;
  const s = summarize(q.data);
  const groups = [...new Set(q.data.map((i) => i.group))];
  return (
    <div className="hx-checks">
      <p className={`hx-checks__sum ${s.complete ? "c-sea" : s.fail ? "c-ember" : "c-mist"}`}>
        <b className="mono">
          {s.ok}/{q.data.length}
        </b>{" "}
        {s.complete ? "rules pass on chain." : `pass · ${s.fail} fail · ${s.unknown} unknown. Read the rows below before taking part.`}
      </p>
      {groups.map((g) => {
        const items = q.data.filter((i) => i.group === g);
        const passed = items.filter((i) => i.status === "ok").length;
        return (
          <details key={g} className="hx-group">
            <summary>
              <span>{g}</span>
              <span className="mono c-faint">
                {passed}/{items.length}
              </span>
            </summary>
            <dl className="lp-rows">
              {items.map((i) => (
                <div key={i.id} className={`lp-row is-${STATE[i.status]}`}>
                  <dt>
                    <StateDot state={STATE[i.status]} label={WORD[i.status]} /> {i.label}
                  </dt>
                  <dd>
                    <span className={i.status === "ok" ? "c-sea" : i.status === "fail" ? "c-ember" : "c-mist"}>{WORD[i.status]}</span>
                    {i.detail ? <span className="lp-src mono">{i.detail}</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        );
      })}
      <p className="hx-sub">
        A passing check is not a verdict on the token. The creator can still bid from another wallet. If the pool cannot be created, only the
        creator can recover the funds, after a one-day wait. <a href="/launchpad#risks">What is checked, and what is not →</a>
      </p>
    </div>
  );
}

/** Clearing price over time as a step line: the price holds until the next checkpoint. */
export function PriceChart({ points, empty }: { points: { x: number; y: number }[]; empty: string }) {
  if (points.length < 2)
    return (
      <div className="hx-chart">
        <p className="hx-chart__empty mono">{empty}</p>
      </div>
    );
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys) * 0.96, Math.max(...ys) * 1.04];
  const X = (x: number) => ((x - x0) / (x1 - x0 || 1)) * 100;
  const Y = (y: number) => 100 - ((y - y0) / (y1 - y0 || 1)) * 100;
  let d = `M ${X(points[0].x)} ${Y(points[0].y)}`;
  for (let i = 1; i < points.length; i++) d += ` H ${X(points[i].x)} V ${Y(points[i].y)}`;
  return (
    <div className="hx-chart">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Clearing price over time">
        <defs>
          <linearGradient id="hx-chart-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e9b75f" stopOpacity="0.22" />
            <stop offset="1" stopColor="#e9b75f" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[25, 50, 75].map((g) => (
          <line key={g} className="grid" x1="0" x2="100" y1={g} y2={g} />
        ))}
        <path className="area" d={`${d} V 100 H ${X(points[0].x)} Z`} fill="url(#hx-chart-fill)" />
        <path className="line" d={d} />
      </svg>
    </div>
  );
}

export function launchStatus(start: bigint, end: bigint, head?: bigint): { s: "soon" | "live" | "done"; label: string } {
  if (head === undefined) return { s: "soon", label: "…" };
  if (head < start) return { s: "soon", label: "Upcoming" };
  if (head < end) return { s: "live", label: "Sale live" };
  return { s: "done", label: "Ended" };
}

/** "≈12 min" from a block distance and the block speed. */
export function eta(blocks: bigint, perSecond?: number): string {
  if (!perSecond || blocks <= 0n) return "–";
  const s = Number(blocks) / perSecond;
  if (s < 90) return `≈${Math.round(s)} s`;
  if (s < 5400) return `≈${Math.round(s / 60)} min`;
  if (s < 172800) return `≈${(s / 3600).toFixed(1)} h`;
  return `≈${Math.round(s / 86400)} days`;
}
