"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BrandIcon } from "@/components/Brand";
import { TokenMark } from "@/components/TokenMark";
import { DEPLOY, NETWORK, type Deployment } from "@/lib/launch/net";
import { fmtEth, fmtPrice, Q96 } from "@/lib/launch/price";
import { launchesLive, listInstant } from "@/lib/launch/reads";
import { Notice, eta, launchStatus, useClient, useRate } from "./ui";

/* eslint-disable @next/next/no-img-element */

type Row = {
  key: string;
  href: string;
  token: string;
  image?: string;
  symbol: string;
  name: string;
  mode: "Fair launch" | "Instant";
  tone: "sea" | "gold" | "ember" | "mist";
  status: string;
  raised?: { now: bigint; target: bigint };
  priceQ96: bigint;
  time: string;
  sort: number;
};

const TABS = [
  { key: "all", label: "All" },
  { key: "sale", label: "Sales" },
  { key: "instant", label: "Instant" },
] as const;

/** Every launch made through HEXTRACE Launch, both kinds, read straight from the chain. */
export function Board() {
  const c = useClient();
  const rate = useRate();
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");
  const sales = useQuery({ queryKey: ["board-sales"], queryFn: () => launchesLive(c, DEPLOY as Deployment), enabled: !!DEPLOY, refetchInterval: 12_000 });
  const instant = useQuery({ queryKey: ["board-instant"], queryFn: () => listInstant(c, DEPLOY as Deployment), enabled: !!DEPLOY, refetchInterval: 12_000 });
  const head = rate.data?.head;
  const per = rate.data?.perSecond;

  if (!DEPLOY)
    return (
      <Notice tone="warn">
        <b>Not live yet.</b> The HEXTRACE Launch contracts are not deployed on {NETWORK === "mainnet" ? "Ethereum mainnet" : "the local fork"} yet.
      </Notice>
    );

  const rows: Row[] = [];
  for (const l of sales.data?.launches ?? []) {
    const st = launchStatus(l.startBlock, l.endBlock, head);
    const status =
      st.s === "live" ? { tone: "gold" as const, s: "Sale live" } : st.s === "soon" ? { tone: "mist" as const, s: "Sale opens soon" } : !l.state.isGraduated ? { tone: "ember" as const, s: "Missed, refunds" } : l.migrated ? { tone: "sea" as const, s: "Trading" } : { tone: "sea" as const, s: "Target reached" };
    rows.push({
      key: l.auction,
      href: `/launchpad/auction?a=${l.auction}`,
      token: l.token,
      image: l.image,
      symbol: l.symbol,
      name: l.name,
      mode: "Fair launch",
      tone: status.tone,
      status: status.s,
      raised: { now: l.state.currencyRaised, target: l.required },
      priceQ96: l.state.clearingPrice,
      time: head === undefined ? "…" : st.s === "soon" ? `opens ${eta(l.startBlock - head, per)}` : st.s === "live" ? `ends ${eta(l.endBlock - head, per)}` : `${eta(head - l.endBlock, per).replace("≈", "")} ago`,
      sort: st.s === "live" ? 3e12 + Number(l.endBlock) : st.s === "soon" ? 2e12 - Number(l.startBlock) : Number(l.endBlock),
    });
  }
  for (const l of instant.data ?? []) {
    const tokPerEth = (l.sqrtPriceX96 * l.sqrtPriceX96) / Q96;
    rows.push({
      key: l.token,
      href: `/launchpad/token?t=${l.token}`,
      token: l.token,
      image: l.image,
      symbol: l.symbol,
      name: l.name,
      mode: "Instant",
      tone: "sea",
      status: "Trading",
      priceQ96: tokPerEth > 0n ? (Q96 * Q96) / tokPerEth : 0n,
      time: head === undefined ? "…" : `${eta(head - l.block, per).replace("≈", "")} ago`,
      sort: Number(l.block),
    });
  }
  const shown = rows.filter((r) => tab === "all" || (tab === "sale" ? r.mode === "Fair launch" : r.mode === "Instant")).sort((a, b) => b.sort - a.sort);
  const loading = sales.isLoading || instant.isLoading;

  return (
    <section className="hx-board" aria-label="Launches">
      <div className="lt-bar">
        <div className="lt-tabs" role="tablist" aria-label="Filter launches">
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? "is-on" : ""} onClick={() => setTab(t.key)}>
              {t.label}
              <span className="mono">{t.key === "all" ? rows.length : rows.filter((r) => (t.key === "sale" ? r.mode === "Fair launch" : r.mode === "Instant")).length}</span>
            </button>
          ))}
        </div>
        <span className="mono c-faint hx-board__note">{loading ? "reading the chain…" : "launched here · read from the chain"}</span>
      </div>
      {!loading && !shown.length ? (
        <p className="feed-empty">Nothing launched here yet. The first launch shows up the moment it lands in a block.</p>
      ) : (
        <div className="lt-table hx-board__table" role="table" aria-label="Launches made with HEXTRACE Launch">
          <div className="lt-row lt-head mono" role="row">
            <span role="columnheader">Launch</span>
            <span role="columnheader">Status</span>
            <span role="columnheader">Raised / target</span>
            <span role="columnheader">Price</span>
            <span role="columnheader">Time</span>
          </div>
          {shown.map((r) => {
            const reach = r.raised && r.raised.target > 0n ? Math.min(100, Number((r.raised.now * 1000n) / r.raised.target) / 10) : 0;
            return (
              <Link key={r.key} href={r.href} className="lt-row lt-item" role="row">
                <span className="lt-launch" role="cell">
                  <span className="tlogo" style={{ width: 38, height: 38 }}>
                    {r.image ? <img src={r.image} alt="" width={38} height={38} /> : <TokenMark address={r.token} size={38} />}
                    <span className="tlogo-badge">
                      <BrandIcon name="ethereum" size={16} />
                    </span>
                  </span>
                  <span className="lt-name">
                    <span className="lt-line1">
                      <b>
                        {r.symbol}
                        <span className="c-faint">/ETH</span>
                      </b>
                      <span className={`lt-chip ${r.mode === "Instant" ? "lt-chip-mist" : ""}`}>{r.mode}</span>
                    </span>
                    <span className="lt-line2">
                      <span className="lt-detail">{r.name}</span>
                    </span>
                  </span>
                </span>
                <span role="cell">
                  <span className={`lt-pill pill-${r.tone}`}>
                    <i aria-hidden /> {r.status}
                  </span>
                </span>
                <span className="lt-num" role="cell">
                  {r.raised ? (
                    <>
                      <b>
                        {fmtEth(r.raised.now, 3)} <small className="c-faint">/ {fmtEth(r.raised.target, 2)}</small>
                      </b>
                      <span className="lt-bar-mini" aria-hidden>
                        <i className={reach >= 100 ? "" : "is-gold"} style={{ width: `${reach}%` }} />
                      </span>
                    </>
                  ) : (
                    <span className="c-faint">no sale</span>
                  )}
                </span>
                <span className="lt-num" role="cell">
                  <b>{r.priceQ96 > 0n ? fmtPrice(r.priceQ96) : "—"}</b>
                  <small className="c-faint">ETH per token</small>
                </span>
                <span className="lt-num lt-age mono" role="cell">
                  {r.time}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
