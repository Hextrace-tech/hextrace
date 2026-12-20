"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { type LaunchDetail, type LaunchRow, PROTOCOL, ago, eth, pct, short } from "@/lib/engine";
import { useExamples } from "@/lib/examples";
import { HERO_FACTS, SAMPLE, type Fact as SampleFact } from "@/lib/sample";
import { BrandIcon, quoteBrand } from "./Brand";
import { useInView } from "./Motion";

type Callout = SampleFact;
type Card = { symbol: string; kind: string; token: string; pool: string; poolLabel: string; block: string; hash: string };

const SAMPLE_FEED = [
  { id: "s1", t: "$TIDE", kind: "v4 · hook", age: "12s" },
  { id: "s2", t: "$ORBA", kind: "CCA auction", age: "48s" },
  { id: "s3", t: "$KILN", kind: "v3", age: "1m" },
  { id: "s4", t: "$MERE", kind: "v4 · no hook", age: "3m" },
  { id: "s5", t: "$LUMA", kind: "v2", age: "6m" },
];

/** Turns a real report into the eight callouts around the card. Words stay neutral; unread values stay unknown. */
function callouts(d: LaunchDetail): Callout[] {
  const f = d.report?.facts ?? {};
  const s0 = f["sell.n+0"];
  const s20 = f["sell.n+20"];
  const block = d.report ? Number(d.report.pin.number).toLocaleString("en-US") : "";
  const loss = (x?: { state: string; value?: unknown }) => (x?.state === "read" ? pct((x.value as { lossBps: number }).lossBps) : null);
  const sellReason = s0?.state === "revert" ? ((s0.value as { reason: string; step: string }) ?? { reason: "", step: "" }) : null;

  const hook = f["hook.flags"];
  const hv = hook?.state === "read" ? (hook.value as { set: string[]; returnsDelta: string[] }) : null;
  const fee = f["pool.fee"];
  const fv = fee?.state === "read" ? (fee.value as { kind: string; percent?: number }) : null;
  const buyers = f["buyers.first3"];
  const bv = buyers?.state === "read" ? (buyers.value as { wallets: unknown[]; totalShareBps: number }) : null;
  const fund = f["funding.trail"];
  const fu = fund?.state === "read" ? (fund.value as { stoppedAt: string | null; hops: unknown[] }) : null;
  const pool = f["pool.state"];
  const pv = pool?.state === "read" ? (pool.value as { activeLiquidity: string; quoteReserve?: string }) : null;
  const proxy = f["token.proxy"];

  return [
    {
      label: "Sell path",
      value:
        s0?.state === "read"
          ? `works at block ${block}`
          : sellReason
            ? /no tokens/.test(sellReason.reason)
              ? "buy returns no tokens"
              : `reverted at ${sellReason.step}`
            : "not simulated for this pair",
      state: s0?.state === "read" ? "read" : s0?.state === "revert" ? "revert" : "unknown",
      side: "left",
    },
    {
      label: "Round-trip loss",
      value: loss(s0) ? `${loss(s0)} → ${loss(s20) ?? "?"} after 20 blocks` : "not measured",
      state: loss(s0) ? "read" : "unknown",
      side: "left",
    },
    {
      label: "Hook flags",
      value: hv ? `${hv.set.length} of 14 set${hv.returnsDelta.length ? ` · ${hv.returnsDelta.length} change amounts` : ""}` : "no hook on this pool",
      state: "read",
      side: "left",
    },
    {
      label: "Fee field",
      value: fv ? (fv.kind === "dynamic" ? "dynamic · cap not visible" : `${fv.percent}% fixed`) : d.launch.protocol === "uniswap-v4" ? "not read" : "set by the pool tier",
      state: fv ? (fv.kind === "dynamic" ? "unknown" : "read") : d.launch.protocol === "uniswap-v4" ? "unknown" : "read",
      side: "left",
    },
    {
      label: "First-block buyers",
      value: bv ? `${pct(bv.totalShareBps)} of supply · ${bv.wallets.length} wallets` : "not read",
      state: bv ? "read" : "unknown",
      side: "right",
    },
    {
      label: "Funding",
      value: fu ? (fu.stoppedAt ? `first ETH from ${fu.stoppedAt}` : `${fu.hops.length} hops back, unnamed`) : "not read yet",
      state: fu ? "read" : "unknown",
      side: "right",
    },
    {
      label: "Liquidity now",
      value: pv ? (pv.activeLiquidity === "0" ? "0 at the current price" : pv.quoteReserve ? `${eth(pv.quoteReserve)} in pool` : "active in range") : "not read",
      state: pv ? (pv.activeLiquidity === "0" ? "revert" : "read") : "unknown",
      side: "right",
    },
    {
      label: "Proxy slots",
      value: proxy?.state === "read" ? "upgradeable proxy" : "empty · no proxy found",
      state: proxy?.state === "read" ? "read" : "unknown",
      side: "right",
    },
  ];
}

function cardOf(d: LaunchDetail): Card {
  const l = d.launch;
  return {
    symbol: l.summary?.symbol ?? l.symbol ?? "?",
    kind: `${PROTOCOL[l.protocol]}${l.summary?.hook ? " · hooked pool" : l.protocol === "uniswap-v4" ? " · no hook" : ""}`,
    token: short(l.token, 6, 4),
    pool: l.poolId ? short(l.poolId, 6, 4) : short(l.pool, 6, 4),
    poolLabel: l.poolId ? "Pool ID" : "Pool",
    block: d.report ? Number(d.report.pin.number).toLocaleString("en-US") : "—",
    hash: d.report ? short(d.report.pin.hash, 6, 4) : "—",
  };
}

const SAMPLE_CARD: Card = {
  symbol: SAMPLE.token,
  kind: "Uniswap v4 · hooked pool",
  token: SAMPLE.tokenAddress,
  pool: SAMPLE.poolId,
  poolLabel: "Pool ID",
  block: SAMPLE.block.toLocaleString("en-US"),
  hash: SAMPLE.blockHash,
};

// The product shot under the hero. With the engine running it shows a real report from the last hour
// (and the feed on the left switches between real launches); without it, a sample clearly tagged as such.
export function InspectWindow() {
  const ex = useExamples(60);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<LaunchDetail | null>(null);
  const [ref, seen] = useInView<HTMLDivElement>("0px 0px -20% 0px");
  const [n, setN] = useState(0);

  const id = selected ?? ex?.showcase?.id ?? null;
  useEffect(() => {
    if (!id) return;
    let alive = true;
    fetch(`/hx/launch/${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: LaunchDetail | null) => alive && d?.report && setDetail(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id]);

  const live = !!detail;
  const facts = useMemo(() => (detail ? callouts(detail) : HERO_FACTS), [detail]);
  const card = detail ? cardOf(detail) : SAMPLE_CARD;

  // Facts are read one after another whenever the shown report changes.
  useEffect(() => {
    if (!seen) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setN(facts.length);
      return;
    }
    setN(0);
    let i = 0;
    const t = window.setInterval(() => {
      i += 1;
      setN(i);
      if (i >= facts.length) window.clearInterval(t);
    }, 260);
    return () => window.clearInterval(t);
  }, [seen, facts]);

  const done = facts.slice(0, n);
  const read = done.filter((f) => f.state === "read").length;
  const unknown = done.filter((f) => f.state === "unknown").length;
  const reverted = done.filter((f) => f.state === "revert").length;

  const feed: { id: string; t: string; kind: string; age: string; row?: LaunchRow }[] = ex?.rows.length
    ? ex.rows
        .filter((r) => r.checks > 0)
        .slice(0, 6)
        .map((r) => ({
          id: r.id,
          t: r.summary?.symbol ?? r.symbol ?? "?",
          kind: `${r.protocol.replace("uniswap-", "")}${r.summary?.hook ? " · hook" : ""}`,
          age: ago(r.block, ex.head),
          row: r,
        }))
    : SAMPLE_FEED;

  return (
    <div className="window-wrap" ref={ref}>
      <div className={`window ${seen ? "is-in" : ""}`}>
        <div className="window-bar">
          <span className="dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span className="window-url mono">{live ? `hextrace · /launch/${detail!.launch.id}` : SAMPLE.url}</span>
          {live ? (
            <span className="tag-live mono">
              <i aria-hidden /> Live
            </span>
          ) : (
            <span className="tag-sample mono">Sample</span>
          )}
        </div>

        <div className="window-body">
          <aside className="feed" aria-label={live ? "Recent launches" : "Recent launches (sample)"}>
            <p className="feed-head mono">
              <i className="live-dot" aria-hidden /> New launches
            </p>
            <ul>
              {feed.map((f) => {
                const on = live ? detail!.launch.id === f.id : f.id === "s1";
                const quote = f.row ? quoteBrand(f.row.quote) : null;
                return (
                  <li key={f.id} className={on ? "is-on" : ""}>
                    {f.row ? (
                      <button className="feed-pick" onClick={() => setSelected(f.id)} aria-pressed={on}>
                        <span className="feed-t">
                          {quote ? <BrandIcon name={quote} size={14} /> : null}
                          {f.t}
                        </span>
                        <span className="feed-k mono">{f.kind}</span>
                        <span className="feed-a mono">{f.age}</span>
                      </button>
                    ) : (
                      <>
                        <span className="feed-t">{f.t}</span>
                        <span className="feed-k mono">{f.kind}</span>
                        <span className="feed-a mono">{f.age}</span>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="feed-foot mono">{live ? "Click a launch to read its report." : "Read from block logs, including private launches."}</p>
          </aside>

          <div className="stage">
            <div className="stage-grid" aria-hidden />
            <ul className="callouts callouts-left">
              {facts
                .filter((f) => f.side === "left")
                .map((f) => (
                  <CalloutItem key={f.label} fact={f} shown={done.includes(f)} />
                ))}
            </ul>

            <div className="report-card">
              <div className="rc-top">
                <span className="rc-token">{card.symbol}</span>
                <span className="rc-kind mono">{card.kind}</span>
              </div>
              <dl className="rc-meta mono">
                <div>
                  <dt>Token</dt>
                  <dd>{card.token}</dd>
                </div>
                <div>
                  <dt>{card.poolLabel}</dt>
                  <dd>{card.pool}</dd>
                </div>
                <div>
                  <dt>Block</dt>
                  <dd>{card.block}</dd>
                </div>
                <div>
                  <dt>Hash</dt>
                  <dd>{card.hash}</dd>
                </div>
              </dl>
              <div className="rc-meter" aria-hidden>
                {facts.map((f, i) => (
                  <i key={f.label} className={i < n ? `is-${f.state}` : ""} />
                ))}
              </div>
              <p className="rc-note">Facts, not a verdict. Every line names the block it was read at.</p>
            </div>

            <ul className="callouts callouts-right">
              {facts
                .filter((f) => f.side === "right")
                .map((f) => (
                  <CalloutItem key={f.label} fact={f} shown={done.includes(f)} />
                ))}
            </ul>
          </div>
        </div>

        <div className="window-foot">
          <p className="mono" aria-live="polite">
            <b className="c-sea">{read}</b> read · <b className="c-mist">{unknown}</b> unknown
            {reverted ? (
              <>
                {" "}
                · <b className="c-ember">{reverted}</b> reverted
              </>
            ) : null}{" "}
            · pinned to block {card.block}
          </p>
          {live ? (
            <Link href={`/launch/${detail!.launch.id}`} className="btn btn-light btn-sm">
              Open full report
            </Link>
          ) : (
            <Link href="/launches" className="btn btn-light btn-sm">
              See live launches
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

function CalloutItem({ fact, shown }: { fact: Callout; shown: boolean }) {
  return (
    <li className={`callout is-${fact.state} ${shown ? "is-shown" : ""}`}>
      <span className="callout-dot" aria-hidden>
        {fact.state === "read" ? (
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
            <path d="m2.5 6.2 2.3 2.3 4.7-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : fact.state === "revert" ? (
          <b>!</b>
        ) : (
          <b>?</b>
        )}
      </span>
      <span className="callout-text">
        <span className="callout-label">{fact.label}</span>
        <span className="callout-value mono">{fact.value}</span>
      </span>
      <span className="callout-line" aria-hidden />
    </li>
  );
}
