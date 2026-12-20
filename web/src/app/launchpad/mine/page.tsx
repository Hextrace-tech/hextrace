"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { BrandIcon } from "@/components/Brand";
import { TokenMark } from "@/components/TokenMark";
import { NeedsDeploy, Notice, TxButton, useClient, useRate } from "@/components/launchpad/ui";
import { claimFees, collectFees } from "@/lib/launch/actions";
import { short, type Deployment } from "@/lib/launch/net";
import { fmtEth, fmtToken } from "@/lib/launch/price";
import { myLaunches, type MyLaunch } from "@/lib/launch/reads";

/* eslint-disable @next/next/no-img-element */

/** The creator's own page: every token this wallet launched here, its state, and the fees waiting for it. */
export default function MyLaunchesPage() {
  return (
    <>
      <nav className="lp-crumbs mono" aria-label="Breadcrumb">
        <Link href="/launchpad">Launch</Link>
        <span aria-hidden>/</span>
        <span className="c-faint">Your launches</span>
      </nav>
      <section className="page-head hx-launch-head">
        <h1 className="page-title">
          Your launches, <em>and what they earn.</em>
        </h1>
        <p className="sec-lede">Every token this wallet launched here, read from the chain. Swap fees collect in the pool; move them to the vault, then claim them to your wallet.</p>
      </section>
      <NeedsDeploy>{(d) => <Mine d={d} />}</NeedsDeploy>
    </>
  );
}

function Mine({ d }: { d: Deployment }) {
  const c = useClient();
  const rate = useRate();
  const { address } = useConnection();
  const q = useQuery({
    queryKey: ["mine", address, rate.data?.head !== undefined],
    enabled: !!address && !!rate.data,
    queryFn: () => myLaunches(c, d, address!, rate.data?.head),
    refetchInterval: 20_000,
  });
  if (!address) return <Notice>Connect the wallet you launched with (top right) to see its tokens.</Notice>;
  if (q.isLoading || !q.data) return <p className="hx-sub">Looking for the tokens {short(address)} launched…</p>;
  const list = q.data;
  if (!list.length)
    return (
      <p className="feed-empty">
        {short(address)} has not launched a token here yet. <Link href="/launchpad">Launch one →</Link>
      </p>
    );

  const eth = list.reduce((s, l) => s + l.fees.eth, 0n);
  const trading = list.filter((l) => l.status.label === "Trading").length;
  const glance = [
    { q: "Tokens launched", a: String(list.length), sub: `${list.filter((l) => l.kind === "instant").length} instant · ${list.filter((l) => l.kind === "sale").length} fair launch` },
    { q: "Trading now", a: String(trading), sub: "with a locked Uniswap pool" },
    { q: "Fees in the vault", a: `${fmtEth(eth, 5)} ETH`, sub: "ready to claim to this wallet" },
  ];

  return (
    <>
      <section className="lp-glance hx-mine-glance" aria-label="At a glance">
        {glance.map((g, i) => (
          <div key={g.q} className="glance tone-plain" style={{ "--i": i } as React.CSSProperties}>
            <span className="glance-q">{g.q}</span>
            <b className="glance-a">{g.a}</b>
            <span className="glance-sub">{g.sub}</span>
          </div>
        ))}
      </section>
      <div className="hx-mine" role="list">
        {list.map((l) => (
          <Row key={l.token} l={l} d={d} owner={address} />
        ))}
      </div>
    </>
  );
}

function Row({ l, d, owner }: { l: MyLaunch; d: Deployment; owner: `0x${string}` }) {
  const reach = l.sale && l.sale.target > 0n ? Math.min(100, Number((l.sale.raised * 1000n) / l.sale.target) / 10) : 0;
  return (
    <article className="hx-mine__row" role="listitem">
      <Link href={l.href} className="hx-mine__token">
        <span className="tlogo" style={{ width: 44, height: 44 }}>
          {l.image ? <img src={l.image} alt="" width={44} height={44} /> : <TokenMark address={l.token} size={44} />}
          <span className="tlogo-badge">
            <BrandIcon name="ethereum" size={18} />
          </span>
        </span>
        <span>
          <b>
            {l.symbol}
            <span className="c-faint">/ETH</span>
          </b>
          <small>
            {l.name} · {short(l.token)}
          </small>
        </span>
        <span className={`lt-chip ${l.kind === "instant" ? "lt-chip-mist" : ""}`}>{l.kind === "instant" ? "Instant" : "Fair launch"}</span>
      </Link>
      <div className="hx-mine__state">
        <span className={`lt-pill pill-${l.status.tone}`}>
          <i aria-hidden /> {l.status.label}
        </span>
        {l.sale && !l.sale.migrated ? (
          <span className="mono c-faint">
            {fmtEth(l.sale.raised, 3)} / {fmtEth(l.sale.target, 3)} ETH ({reach}%)
          </span>
        ) : null}
      </div>
      <div className="hx-mine__fees">
        <span className="mono">
          <b>{fmtEth(l.fees.eth, 5)} ETH</b>
          {l.fees.token > 0n ? <small> + {fmtToken(l.fees.token)} {l.symbol}</small> : null}
        </span>
        <small className="c-faint">{l.tokenIds.length ? "in the vault for you" : l.kind === "sale" ? "fees start once the pool exists" : "—"}</small>
      </div>
      <div className="hx-mine__acts">
        {l.tokenIds.length ? (
          <>
            <TxButton ghost label="Collect new fees" run={() => collectFees(owner, d, l.tokenIds)} done={{ title: "Fees moved to the vault", body: `${l.symbol}'s swap fees are ready to claim.` }} />
            <TxButton label="Claim" disabled={l.fees.eth === 0n && l.fees.token === 0n} run={() => claimFees(owner, d, l.tokenIds[0])} done={{ title: "Fees claimed", body: `${l.symbol}'s fees are in your wallet.` }} />
          </>
        ) : null}
        <Link href={l.href} className="btn btn-ghost btn-sm">
          Open →
        </Link>
      </div>
    </article>
  );
}
