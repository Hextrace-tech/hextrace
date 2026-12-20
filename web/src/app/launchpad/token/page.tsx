"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { isAddress, type Address } from "viem";
import { BrandIcon } from "@/components/Brand";
import { Copy } from "@/components/Copy";
import { TokenMark } from "@/components/TokenMark";
import { Hextrace } from "@/components/launchpad/AuctionView";
import { NeedsDeploy, Notice, TxButton, eta, useClient, useRate } from "@/components/launchpad/ui";
import { claimFees, collectFees } from "@/lib/launch/actions";
import { INSTANT } from "@/lib/launch/config";
import { NETWORK, explorerAddress, same, short, type Deployment } from "@/lib/launch/net";
import { fmtEth, fmtPrice, fmtToken, Q96 } from "@/lib/launch/price";
import { instantPosition, listInstant } from "@/lib/launch/reads";
import { Kicker } from "@/components/Glyph";

/* eslint-disable @next/next/no-img-element */

export default function TokenPage() {
  return (
    <Suspense fallback={<p className="hx-sub">Loading…</p>}>
      <Inner />
    </Suspense>
  );
}

function Inner() {
  const t = useSearchParams().get("t") ?? "";
  if (!isAddress(t)) return <Notice tone="fail">This link has no valid token address.</Notice>;
  return <NeedsDeploy>{(d) => <View d={d} token={t as Address} />}</NeedsDeploy>;
}

const OPEN_Q96 = (() => {
  // Opening price in ETH per token (Q96) from the strategy's fixed tick: token per ETH = 1.0001^tick.
  const tokPerEth = 1.0001 ** INSTANT.initialTick;
  return BigInt(Math.round((1 / tokPerEth) * 2 ** 96));
})();

function View({ d, token }: { d: Deployment; token: Address }) {
  const c = useClient();
  const rate = useRate();
  const { address } = useConnection();
  const q = useQuery({ queryKey: ["instant", token], queryFn: () => listInstant(c, d, token), refetchInterval: 12_000 });
  const row = q.data?.[0];
  const pos = useQuery({ queryKey: ["instant-pos", row?.tx], enabled: !!row, queryFn: () => instantPosition(c, d, row!.tx), refetchInterval: 15_000 });
  if (q.isLoading) return <p className="hx-sub">Reading the launch from the chain…</p>;
  if (!row) return <Notice tone="warn">No instant launch through HEXTRACE Launch has this token address.</Notice>;

  const tokPerEth = (row.sqrtPriceX96 * row.sqrtPriceX96) / Q96;
  const priceQ96 = tokPerEth > 0n ? (Q96 * Q96) / tokPerEth : 0n;
  const change = OPEN_Q96 > 0n && priceQ96 > 0n ? (Number((priceQ96 * 10_000n) / OPEN_Q96) / 100 - 100).toFixed(1) : null;
  const head = rate.data?.head;
  const isCreator = !!address && !!pos.data?.beneficiary && same(address, pos.data.beneficiary);
  const glance = [
    { q: "Status", a: "Trading", sub: "since its launch block", tone: "sea" },
    { q: "Price now", a: `${fmtPrice(priceQ96)} ETH`, sub: change === null ? "per token" : `${Number(change) >= 0 ? "+" : ""}${change}% since the opening price`, tone: "plain" },
    { q: "Supply", a: "1B", sub: `all of it went into the pool as LP`, tone: "plain" },
    { q: "Fees for the creator", a: pos.data ? `${fmtEth(pos.data.fees.eth, 4)} ETH` : "…", sub: "in the vault, claimable by the creator", tone: "plain" },
    { q: "Launched", a: head ? `${eta(head - row.block, rate.data?.perSecond).replace("≈", "")} ago` : "…", sub: `block ${row.block.toLocaleString("en-US")}`, tone: "plain" },
  ];

  return (
    <>
      <nav className="lp-crumbs mono" aria-label="Breadcrumb">
        <Link href="/launchpad">Launch</Link>
        <span aria-hidden>/</span>
        <span className="c-faint">{row.symbol}</span>
      </nav>
      <header className="lp-head hx-head">
        <div className="lp-head-main">
          <div className="lp-id">
            <span className="tlogo" style={{ width: 64, height: 64 }}>
              {row.image ? <img src={row.image} alt="" width={64} height={64} /> : <TokenMark address={row.token} size={64} />}
              <span className="tlogo-badge">
                <BrandIcon name="ethereum" size={26} />
              </span>
            </span>
            <div className="lp-id-text">
              <h1>
                {row.symbol}
                <span>/ETH</span>
              </h1>
              <p className="lp-sub">
                <span>{row.name}</span>
                <span className="lp-proto">
                  <BrandIcon name="uniswap" size={15} /> Instant launch · Uniswap v4 · fee {INSTANT.lpFee / 10_000}%
                </span>
              </p>
            </div>
          </div>
          <div className="lp-addrs mono">
            <Addr label="Token" value={row.token} />
            {pos.data?.beneficiary ? <Addr label="Creator" value={pos.data.beneficiary} /> : null}
          </div>
        </div>
        <div className="lp-cta">
          <a className="btn btn-gold btn-sm" href={`https://app.uniswap.org/swap?chain=mainnet&outputCurrency=${row.token}`} target="_blank" rel="noopener noreferrer">
            Trade on Uniswap ↗
          </a>
        </div>
      </header>

      <section className="lp-glance" aria-label="At a glance">
        {glance.map((g, i) => (
          <div key={g.q} className={`glance tone-${g.tone}`} style={{ "--i": i } as React.CSSProperties}>
            <span className="glance-q">{g.q}</span>
            <b className="glance-a">
              <i aria-hidden />
              {g.a}
            </b>
            <span className="glance-sub">{g.sub}</span>
          </div>
        ))}
      </section>

      <div className="lp-body">
        <div className="lp-main">
          <section className="lp-sec">
            <header className="lp-sec-head">
              <p className="mono">
                <Kicker icon="pool" label="Pool" />
              </p>
              <h2>
                The whole supply is in the pool, <em className="c-sea">locked for good</em>
              </h2>
              <p className="lp-lede">Set by Uniswap&apos;s InstantLaunchStrategy in the launch transaction. None of it can change.</p>
            </header>
            <dl className="lp-rows">
              <div className="lp-row">
                <dt>Pool</dt>
                <dd className="mono">
                  ETH/{row.symbol} · fee {row.key.fee / 10_000}% · tick spacing {row.key.tickSpacing} · {row.key.hooks === "0x0000000000000000000000000000000000000000" ? "no hook" : short(row.key.hooks)}
                </dd>
              </div>
              <div className="lp-row is-read">
                <dt>LP position</dt>
                <dd className="c-sea">{pos.data?.tokenId !== undefined ? `#${pos.data.tokenId}, held by the FeeSplitter ${short(d.feeSplitter)}: no admin, no withdraw function` : "Reading…"}</dd>
              </div>
              <div className="lp-row">
                <dt>Opening price</dt>
                <dd className="mono">{fmtPrice(OPEN_Q96)} ETH per token (about 2.5 ETH for the whole supply)</dd>
              </div>
              <div className="lp-row">
                <dt>Creator tokens</dt>
                <dd>None. The creator got no allocation; every token started in the pool.</dd>
              </div>
              <div className="lp-row">
                <dt>Pool ID</dt>
                <dd className="mono">{row.poolId.slice(0, 18)}…</dd>
              </div>
            </dl>
          </section>
          <section className="lp-sec">
            <header className="lp-sec-head">
              <p className="mono">
                <Kicker icon="coins" label="Fees" />
              </p>
              <h2>Every swap pays the creator {INSTANT.lpFee / 10_000}%</h2>
              <p className="lp-lede">Fees pile up in the pool. Anyone can move them into the vault; only the creator&apos;s wallet can take them out.</p>
            </header>
            <dl className="lp-rows">
              <div className="lp-row">
                <dt>In the vault now</dt>
                <dd className="mono">{pos.data ? `${fmtEth(pos.data.fees.eth)} ETH + ${fmtToken(pos.data.fees.token)} ${row.symbol}` : "…"}</dd>
              </div>
            </dl>
            <div className="hx-actions">
              {address && pos.data?.tokenId !== undefined ? <TxButton ghost label="Move swap fees to the vault" run={() => collectFees(address, d, [pos.data!.tokenId!])} /> : null}
              {isCreator ? <TxButton label="Claim my creator fees" run={() => claimFees(address!, d, pos.data!.tokenId!)} /> : null}
            </div>
          </section>
        </div>
        <aside className="lp-side">
          <Hextrace token={row.token} />
          <div className="lp-card lp-note">
            <p className="lp-card-k mono">First block</p>
            <p>An instant launch is open to anyone from its first block, bots included. The HEXTRACE report shows how much of the supply the first buyers took.</p>
          </div>
        </aside>
      </div>
    </>
  );
}

function Addr({ label, value }: { label: string; value: string }) {
  return (
    <span className="addr">
      <span className="addr-k">{label}</span>
      {NETWORK === "mainnet" ? (
        <a href={explorerAddress(value)} target="_blank" rel="noopener noreferrer">
          {short(value)}
        </a>
      ) : (
        <span title={value}>{short(value)}</span>
      )}
      <Copy value={value} label={label.toLowerCase()} />
    </span>
  );
}
