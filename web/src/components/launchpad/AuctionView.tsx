"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useBalance, useConnection } from "wagmi";
import { encodeAbiParameters, keccak256, parseUnits, type Address } from "viem";
import { BOT_USERNAME, BrandIcon } from "@/components/Brand";
import { Copy } from "@/components/Copy";
import { TokenMark } from "@/components/TokenMark";
import { bid, claim, claimFees, collectFees, exit, migrate, recover, requestRecovery } from "@/lib/launch/actions";
import { NETWORK, RULES, STATE_VIEW, chain, explorerAddress, explorerTx, same, short, type Deployment } from "@/lib/launch/net";
import { fmtEth, fmtPrice, fmtToken, MPS, pct, plainDecimal, priceToQ96, q96ToNumber, Q96, toTick } from "@/lib/launch/price";
import { allBids, myBids, poolPrice, priceHistory, readAuction, readPool, type PoolInfo } from "@/lib/launch/reads";
import { Checker, Notice, PriceChart, TxButton, eta, launchStatus, useClient, useRate } from "./ui";
import { Kicker, type GlyphName } from "@/components/Glyph";

/* eslint-disable @next/next/no-img-element */

type A = NonNullable<Awaited<ReturnType<typeof readAuction>>>;
type Tone = "sea" | "gold" | "ember" | "mist" | "plain";

/** A fair-launch sale, laid out like a HEXTRACE report: who it is, five plain answers, the detail, and the actions on the side. */
export function AuctionView({ d, auction }: { d: Deployment; auction: Address }) {
  const c = useClient();
  const rate = useRate();
  const q = useQuery({ queryKey: ["auction", auction], queryFn: () => readAuction(c, d, auction), refetchInterval: 8_000 });
  const ended0 = !!q.data && rate.data !== undefined && rate.data.head >= q.data.params.endBlock;
  const pool = useQuery({ queryKey: ["pool", auction], queryFn: () => readPool(c, d, auction, q.data!.params.endBlock), refetchInterval: 15_000, enabled: ended0 });
  if (q.isLoading) return <p className="hx-sub">Reading the sale from the chain…</p>;
  if (q.error || !q.data) return <Notice tone="fail">{(q.error as Error)?.message ?? "This sale could not be read."}</Notice>;
  const a = q.data;
  const head = rate.data?.head;
  const per = rate.data?.perSecond;
  const st = launchStatus(a.params.startBlock, a.params.endBlock, head);
  const ended = st.s === "done";
  const price = a.state.clearingPrice > a.params.floorPrice ? a.state.clearingPrice : a.params.floorPrice;
  const reach = a.params.requiredCurrencyRaised > 0n ? Number((a.state.currencyRaised * 1000n) / a.params.requiredCurrencyRaised) / 10 : 0;
  const phase = !ended
    ? { tone: (st.s === "live" ? "gold" : "mist") as Tone, label: st.s === "live" ? "Sale live" : "Upcoming" }
    : a.state.isGraduated
      ? { tone: "sea" as Tone, label: pool.data?.migrated ? "Trading, LP locked" : "Target reached" }
      : { tone: "ember" as Tone, label: "Target missed, refunds open" };

  const glance: { q: string; a: string; sub: string; tone: Tone }[] = [
    {
      q: "Status",
      a: phase.label,
      sub:
        st.s === "soon"
          ? `opens in ${eta(a.params.startBlock - (head ?? 0n), per)}`
          : st.s === "live"
            ? `ends in ${eta(a.params.endBlock - (head ?? 0n), per)}`
            : `ended at block ${a.params.endBlock.toLocaleString("en-US")}`,
      tone: phase.tone,
    },
    { q: ended ? "Final price" : "Price now", a: `${fmtPrice(price)} ETH`, sub: `per token · start ${fmtPrice(a.params.floorPrice)}`, tone: "plain" },
    { q: "Raised", a: `${fmtEth(a.state.currencyRaised, 3)} ETH`, sub: `${reach.toLocaleString("en-US")}% of the ${fmtEth(a.params.requiredCurrencyRaised, 2)} ETH target`, tone: reach >= 100 ? "sea" : "plain" },
    { q: "Sold", a: pct(a.state.totalCleared, a.totalSupply), sub: `of ${fmtToken(a.totalSupply)} ${a.symbol} · ${pct(BigInt(a.state.cumulativeMps), MPS)} of the schedule released`, tone: "plain" },
    { q: "If the target is missed", a: "100% back", sub: "every bidder takes back all their ETH", tone: "plain" },
  ];

  return (
    <>
      <nav className="lp-crumbs mono" aria-label="Breadcrumb">
        <Link href="/launchpad">Launch</Link>
        <span aria-hidden>/</span>
        <span className="c-faint">{a.symbol} sale</span>
      </nav>
      <header className="lp-head hx-head">
        <div className="lp-head-main">
          <div className="lp-id">
            <span className="tlogo" style={{ width: 64, height: 64 }}>
              {a.image ? <img src={a.image} alt="" width={64} height={64} /> : <TokenMark address={a.token} size={64} />}
              <span className="tlogo-badge">
                <BrandIcon name="ethereum" size={26} />
              </span>
            </span>
            <div className="lp-id-text">
              <h1>
                {a.symbol}
                <span>/ETH</span>
              </h1>
              <p className="lp-sub">
                <span>{a.name}</span>
                <span className="lp-proto">
                  <BrandIcon name="uniswap" size={15} /> Fair launch · Uniswap CCA
                </span>
                {a.links.website ? (
                  <a href={a.links.website} target="_blank" rel="noopener noreferrer nofollow">
                    {new URL(a.links.website).hostname.replace(/^www\./, "")} ↗
                  </a>
                ) : null}
                {a.links.x ? (
                  <a href={a.links.x} target="_blank" rel="noopener noreferrer nofollow">
                    @{a.links.x.split("/").pop()} ↗
                  </a>
                ) : null}
              </p>
            </div>
          </div>
          <div className="lp-addrs mono">
            <Addr label="Token" value={a.token} />
            <Addr label="Sale" value={auction} />
            <Addr label="Creator" value={a.migrator.recipient} />
          </div>
        </div>
        <div className="lp-cta">{NETWORK === "local" ? <span className="lt-chip mono">local fork</span> : null}</div>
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
      <div className="hx-progress" aria-label={`${reach}% of the target raised`}>
        <i style={{ transform: `scaleX(${Math.min(100, reach) / 100})` }} className={reach >= 100 ? "is-full" : ""} />
      </div>

      <div className="lp-body">
        <div className="lp-main">
          <PriceSection auction={auction} from={a.createdBlock} />
          <BidsSection a={a} auction={auction} />
          <section className="lp-sec" id="rules">
            <SecHead icon="rules" label="Rules" title="The launch rules, read from the chain" lede="Every setting below is read from the sale, Uniswap's LBPStrategy and the token. None of them can change after the creator signed." />
            <Checker d={d} auction={auction} />
          </section>
          {ended ? <AfterSale d={d} a={a} auction={auction} head={head} /> : <WhatNext a={a} />}
        </div>
        <aside className="lp-side">
          {st.s === "live" && <BidForm a={a} auction={auction} />}
          {st.s === "soon" && (
            <div className="lp-card">
              <p className="lp-card-k mono">Bidding opens soon</p>
              <p className="hx-big mono">{eta(a.params.startBlock - (head ?? 0n), per)}</p>
              <p className="hx-sub">
                At block {a.params.startBlock.toLocaleString("en-US")}. Starting price {fmtPrice(a.params.floorPrice)} ETH per token.
              </p>
            </div>
          )}
          <MyBids a={a} auction={auction} ended={ended} />
          <Hextrace token={a.token} />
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

function SecHead({ icon, label, title, lede }: { icon: GlyphName; label: string; title: ReactNode; lede?: ReactNode }) {
  return (
    <header className="lp-sec-head">
      <p className="mono">
        <Kicker icon={icon} label={label} />
      </p>
      <h2>{title}</h2>
      {lede ? <p className="lp-lede">{lede}</p> : null}
    </header>
  );
}

function Row({ k, v, sub }: { k: string; v: ReactNode; sub?: string }) {
  return (
    <div className="hx-kv">
      <dt>{k}</dt>
      <dd>
        {v}
        {sub && <small>{sub}</small>}
      </dd>
    </div>
  );
}

function PriceSection({ auction, from }: { auction: Address; from: bigint }) {
  const c = useClient();
  const h = useQuery({ queryKey: ["history", auction], queryFn: () => priceHistory(c, auction, from), refetchInterval: 15_000 });
  return (
    <section className="lp-sec" id="price">
      <SecHead icon="price" label="Price" title="One price per block, for everyone in it" lede="The clearing price is set by the bids. During the sale it can only rise; everyone filled in the same block pays the same price." />
      <PriceChart points={(h.data ?? []).map((p) => ({ x: Number(p.block), y: q96ToNumber(p.price) }))} empty="The chart appears once the price has moved a few times." />
    </section>
  );
}

function WhatNext({ a }: { a: A }) {
  return (
    <section className="lp-sec" id="after">
      <SecHead icon="flag" label="After the sale" title="What happens when it ends" />
      <dl className="lp-rows">
        <div className="lp-row">
          <dt>Target reached</dt>
          <dd>
            The ETH raised and the other half of the supply become an ETH/{a.symbol} Uniswap v4 pool at the final price ({RULES.poolFee / 10_000}% fee, no hook). The LP position
            is locked in the FeeSplitter for good.
          </dd>
        </div>
        <div className="lp-row">
          <dt>Target missed</dt>
          <dd>No pool is made, and every bidder takes back 100% of their ETH.</dd>
        </div>
        <div className="lp-row">
          <dt>Who creates the pool</dt>
          <dd>Anyone, a few blocks after the end. It needs no permission from the creator.</dd>
        </div>
      </dl>
    </section>
  );
}

const MULTS = [1.5, 2, 5, 10];

function BidForm({ a, auction }: { a: A; auction: Address }) {
  const { address, isConnected, chainId } = useConnection();
  const balance = useBalance({ address, query: { enabled: !!address, refetchInterval: 15_000 } });
  const current = a.state.clearingPrice > a.params.floorPrice ? a.state.clearingPrice : a.params.floorPrice;
  const [budget, setBudget] = useState("0.1");
  const [max, setMax] = useState(plainDecimal(q96ToNumber(current) * 2));
  let amount = 0n;
  try {
    amount = parseUnits(budget.replace(",", ".") || "0", 18);
  } catch {
    amount = 0n;
  }
  const maxQ = priceToQ96(max);
  const maxTick = maxQ ? toTick(maxQ, a.params.floorPrice, a.params.tickSpacing) : 0n;
  const tooLow = maxTick <= a.state.clearingPrice;
  const estTokens = maxTick > 0n ? (amount * Q96) / maxTick : 0n;
  const over = balance.data ? amount > balance.data.value : false;

  return (
    <div className="lp-card hx-bid">
      <p className="lp-card-k mono">Place a bid</p>
      <label className="hx-field">
        <span className="hx-field__k">
          Budget <small className="mono">{balance.data ? `${fmtEth(balance.data.value, 3)} ETH in wallet` : ""}</small>
        </span>
        <span className="hx-input">
          <input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} aria-invalid={over} />
          <span className="mono">ETH</span>
        </span>
        <small className={over ? "c-ember" : "c-faint"}>{over ? "More than this wallet holds." : "Held by the sale until it ends. Unused ETH comes back."}</small>
      </label>
      <label className="hx-field">
        <span className="hx-field__k">Max price per token</span>
        <span className="hx-input">
          <input inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} aria-invalid={tooLow} />
          <span className="mono">ETH</span>
        </span>
        <span className="hx-chipset" role="group" aria-label="Max price as a multiple of the current price">
          {MULTS.map((m) => {
            const v = plainDecimal(q96ToNumber(current) * m);
            return (
              <button key={m} type="button" className={max === v ? "is-on" : ""} aria-pressed={max === v} onClick={() => setMax(v)}>
                {m}×
              </button>
            );
          })}
        </span>
        <small className={tooLow ? "c-ember" : "c-faint"}>
          {tooLow ? `Must be above the current price (${fmtPrice(a.state.clearingPrice)} ETH).` : `Rounded to the sale's price step: ${maxTick ? fmtPrice(maxTick) : "–"} ETH.`}
        </small>
      </label>
      <dl className="hx-kvs">
        <Row k="Price now" v={<span className="mono">{fmtPrice(current)} ETH</span>} />
        <Row k="You get at least" v={<span className="mono">{fmtToken(estTokens)} {a.symbol}</span>} sub="if the whole budget fills at your max" />
      </dl>
      {!isConnected ? (
        <Notice>Connect a wallet to bid (top right).</Notice>
      ) : chainId !== chain.id ? (
        <Notice tone="warn">Switch your wallet to {chain.name}.</Notice>
      ) : (
        <TxButton
          large
          label={`Bid ${budget || 0} ETH`}
          disabled={amount <= 0n || !maxQ || tooLow || over}
          run={() => bid(address!, auction, maxTick, amount)}
          done={{ title: "Your bid is in", body: `${budget} ETH at up to ${fmtPrice(maxTick)} ETH per token. It shows in the bid list for everyone.` }}
        />
      )}
      <p className="hx-sub">While the price is under your max you buy at the block&apos;s price; once it passes your max, the rest of your ETH is unused and comes back after the sale.</p>
    </div>
  );
}

function MyBids({ a, auction, ended }: { a: A; auction: Address; ended: boolean }) {
  const c = useClient();
  const rate = useRate();
  const { address } = useConnection();
  const bids = useQuery({ queryKey: ["mybids", auction, address], enabled: !!address, queryFn: () => myBids(c, auction, address!, a.createdBlock), refetchInterval: 10_000 });
  if (!address) return null;
  const claimable = rate.data ? rate.data.head >= a.params.claimBlock : false;
  return (
    <div className="lp-card">
      <p className="lp-card-k mono">Your bids · {short(address)}</p>
      {!bids.data?.length ? (
        <p className="hx-sub">{bids.isLoading ? "Looking for your bids…" : "No bids from this wallet yet."}</p>
      ) : (
        <ul className="hx-mybids">
          {bids.data.map((b) => {
            const outbid = b.maxPrice <= a.state.clearingPrice;
            const exited = b.exitedBlock > 0n;
            const tokens = b.exit?.tokens ?? b.tokensFilled;
            const tag = exited ? { t: "sea", w: "Settled" } : outbid ? { t: "gold", w: "Outbid" } : { t: "sea", w: "In" };
            return (
              <li key={String(b.id)}>
                <p className="hx-mybids__top">
                  <b className="mono">{fmtEth(b.amount)} ETH</b>
                  <span className={`lt-pill pill-${tag.t}`}>
                    <i aria-hidden /> {tag.w}
                  </span>
                </p>
                <p className="hx-sub mono">
                  max {fmtPrice(b.maxPrice)} · #{String(b.id)}
                  {exited ? ` · got ${fmtToken(tokens)} ${a.symbol}, ${fmtEth(b.exit?.refund ?? 0n)} ETH back` : ""}
                  {b.claimed ? " · claimed" : ""}
                </p>
                {ended && !exited && (
                  <TxButton
                    ghost
                    label={a.state.isGraduated ? "Settle (take back unused ETH)" : "Take back 100% of my ETH"}
                    run={() => exit(c, address, auction, b.id, b.startBlock, b.maxPrice, a.state.clearingPrice, a.state.isGraduated)}
                    done={a.state.isGraduated ? { title: "Bid settled", body: "Unused ETH is back. Claim your tokens next." } : { title: "ETH returned", body: "100% of this bid is back in your wallet." }}
                  />
                )}
                {exited && a.state.isGraduated && !b.claimed && tokens > 0n && (
                  <TxButton
                    label={claimable ? `Claim ${a.symbol}` : `Claim ${a.symbol} (in ${eta(a.params.claimBlock - (rate.data?.head ?? 0n), rate.data?.perSecond)})`}
                    disabled={!claimable}
                    run={() => claim(address, auction, b.id)}
                    done={{ title: "Tokens claimed", body: `Your ${a.symbol} is in your wallet.` }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Every bid in the sale, live, as a dense table like the live launches board. */
function BidsSection({ a, auction }: { a: A; auction: Address }) {
  const c = useClient();
  const { address } = useConnection();
  const q = useQuery({ queryKey: ["allbids", auction], queryFn: () => allBids(c, auction, a.createdBlock), refetchInterval: 6_000 });
  const known = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (!q.data) return;
    const ids = q.data.map((b) => String(b.id));
    if (!known.current) {
      known.current = new Set(ids);
      return;
    }
    const added = ids.filter((id) => !known.current!.has(id));
    if (!added.length) return;
    added.forEach((id) => known.current!.add(id));
    setFresh(new Set(added));
    const t = setTimeout(() => setFresh(new Set()), 2400);
    return () => clearTimeout(t);
  }, [q.data]);
  const bids = q.data ?? [];
  const total = bids.reduce((s, b) => s + b.amount, 0n);
  const wallets = new Set(bids.map((b) => b.owner.toLowerCase())).size;
  const shown = all ? bids : bids.slice(0, 10);
  return (
    <section className="lp-sec" id="bids">
      <SecHead
        icon="bids" label="Bids"
        title={
          bids.length ? (
            <>
              {bids.length} bid{bids.length === 1 ? "" : "s"} from {wallets} wallet{wallets === 1 ? "" : "s"}, <em className="c-gold">{fmtEth(total, 3)} ETH</em> committed
            </>
          ) : (
            "No bids yet"
          )
        }
        lede="Read from the sale's BidSubmitted events. A bid is in while its max price is above the clearing price."
      />
      {q.isLoading ? (
        <p className="hx-sub">Reading bids from the chain…</p>
      ) : !bids.length ? (
        <p className="lp-empty">The first bid appears here the moment it lands in a block.</p>
      ) : (
        <>
          <div className="hx-table" role="table" aria-label="All bids">
            <div className="hx-tr hx-tr--head mono" role="row">
              <span role="columnheader">Bidder</span>
              <span role="columnheader">Budget</span>
              <span role="columnheader">Max price</span>
              <span role="columnheader">Status</span>
            </div>
            {shown.map((b) => {
              const mine = !!address && same(address, b.owner);
              const live = b.maxPrice > a.state.clearingPrice;
              return (
                <div key={String(b.id)} className={`hx-tr ${fresh.has(String(b.id)) ? "is-fresh" : ""}`} role="row">
                  <span role="cell" className="mono">
                    {NETWORK === "mainnet" ? (
                      <a href={explorerTx(b.tx)} target="_blank" rel="noopener noreferrer" title={b.owner}>
                        {mine ? "You" : short(b.owner)}
                      </a>
                    ) : (
                      <span title={b.owner}>{mine ? "You" : short(b.owner)}</span>
                    )}
                    <small className="c-faint"> · block {b.block.toLocaleString("en-US")}</small>
                  </span>
                  <span role="cell" className="mono num">
                    {fmtEth(b.amount, 3)}
                  </span>
                  <span role="cell" className="mono num">
                    {fmtPrice(b.maxPrice)}
                  </span>
                  <span role="cell">
                    <span className={`lt-pill pill-${live ? "sea" : "gold"}`}>
                      <i aria-hidden /> {live ? "In" : "Outbid"}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
          {bids.length > 10 && (
            <button type="button" className="btn btn-ghost btn-sm hx-more" onClick={() => setAll((v) => !v)}>
              {all ? "Show the latest 10" : `Show all ${bids.length} bids`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function AfterSale({ d, a, auction, head }: { d: Deployment; a: A; auction: Address; head?: bigint }) {
  const c = useClient();
  const rate = useRate();
  const { address } = useConnection();
  const pool = useQuery({ queryKey: ["pool", auction], queryFn: () => readPool(c, d, auction, a.params.endBlock), refetchInterval: 15_000, enabled: head !== undefined });
  const price = useQuery({ queryKey: ["poolprice", pool.data?.poolId], enabled: !!pool.data?.poolId, queryFn: () => poolPrice(c, STATE_VIEW, pool.data!.poolId!) });
  if (head === undefined) return null;
  const mig = a.migrator.migrationBlock;
  const isDev = !!address && a.graffiti === keccak256(encodeAbiParameters([{ type: "address" }], [address]));
  const p = pool.data;
  const tokenPerEth = price.data ? (price.data * price.data) / Q96 : 0n;
  const needsRecovery = !p?.migrated && head >= mig && (!a.state.isGraduated || p?.failed);

  return (
    <section className="lp-sec" id="after">
      <SecHead
        icon="flag" label="After the sale"
        title={
          p?.migrated ? (
            <>
              Trading on Uniswap, <em className="c-sea">liquidity locked</em>
            </>
          ) : needsRecovery || !a.state.isGraduated ? (
            <>
              No pool: <em className="c-ember">refunds open</em>
            </>
          ) : (
            "Target reached, the pool comes next"
          )
        }
      />
      {needsRecovery ? (
        <Recovery a={a} d={d} auction={auction} p={p} />
      ) : !a.state.isGraduated ? (
        <p className="hx-sub">
          Every bidder takes back 100% of their ETH under &quot;Your bids&quot;. From block {mig.toLocaleString("en-US")} the creator can recover the half of the supply held for the
          pool.
        </p>
      ) : !p?.migrated ? (
        <div className="hx-stack">
          <p className="hx-sub">
            {head < mig
              ? `The pool can be created at block ${mig.toLocaleString("en-US")} (${eta(mig - head, rate.data?.perSecond)}). Anyone may trigger it.`
              : "The pool is ready to be created. Anyone may trigger it; nobody can take funds out while doing so."}
          </p>
          {address ? (
            <TxButton label="Create the pool" disabled={head < mig} run={() => migrate(address, d, auction)} done={{ title: "Pool created", body: "The raise is now a Uniswap pool, and its liquidity is locked." }} />
          ) : (
            <Notice>Connect a wallet to trigger the pool step.</Notice>
          )}
        </div>
      ) : (
        <div className="hx-stack">
          <dl className="lp-rows">
            <div className={`lp-row ${p.lockedInSplitter ? "is-read" : "is-revert"}`}>
              <dt>LP position</dt>
              <dd className={p.lockedInSplitter ? "c-sea" : "c-ember"}>
                {p.lockedInSplitter ? `Locked in the FeeSplitter ${short(d.feeSplitter)}: no admin, no withdraw function` : "Not held by the HEXTRACE Launch FeeSplitter"}
              </dd>
            </div>
            <div className="lp-row">
              <dt>Pool price now</dt>
              <dd className="mono">
                {tokenPerEth > 0n ? `${fmtPrice((Q96 * Q96) / tokenPerEth)} ETH` : "–"} · final sale price {fmtPrice(a.state.clearingPrice)} ETH
              </dd>
            </div>
            <div className="lp-row">
              <dt>Fees waiting for the creator</dt>
              <dd className="mono">
                {fmtEth(p.feesForDev.hype)} ETH + {fmtToken(p.feesForDev.token)} {a.symbol}
              </dd>
            </div>
            <div className="lp-row">
              <dt>Pool ID</dt>
              <dd className="mono">{p.poolId?.slice(0, 18)}… (any other pool with this pair is not this launch&apos;s pool)</dd>
            </div>
          </dl>
          <div className="hx-actions">
            <a className="btn btn-light btn-sm" href={`https://app.uniswap.org/swap?chain=mainnet&outputCurrency=${a.token}`} target="_blank" rel="noopener noreferrer">
              Trade on Uniswap ↗
            </a>
            {address && <TxButton ghost label="Move swap fees to the vault" run={() => collectFees(address, d, p.tokenIds)} />}
            {isDev && p.tokenIds.map((id) => <TxButton key={String(id)} label="Claim my creator fees" run={() => claimFees(address!, d, id)} />)}
          </div>
        </div>
      )}
    </section>
  );
}

/** LBPStrategy v4.0.0: only the creator's wallet can recover the funds held for the pool, after a one-day wait. */
function Recovery({ a, d, auction, p }: { a: A; d: Deployment; auction: Address; p?: PoolInfo }) {
  const { address } = useConnection();
  const isRecipient = !!address && same(address, a.migrator.recipient);
  const now = Math.floor(Date.now() / 1000);
  const at = p?.recoveryAt ? Number(p.recoveryAt) : undefined;
  if (p?.recovered) return <p className="hx-sub">The creator recovered the funds held for the pool. No pool was made for this launch.</p>;
  return (
    <div className="hx-stack">
      <p className="hx-sub">
        {a.state.isGraduated ? "The sale reached its target, but the pool could not be created. Bidders keep the tokens they bought." : 'Every bidder takes back 100% of their ETH under "Your bids".'}{" "}
        {at
          ? now < at
            ? `The creator asked to recover the funds held for the pool; that opens ${new Date(at * 1000).toUTCString().replace(" GMT", " UTC")}.`
            : "The creator can now recover the funds held for the pool."
          : "Only the creator can recover the funds held for the pool: ask once, then wait one day."}
      </p>
      {isRecipient && !at && (
        <TxButton ghost label="Request recovery (one-day wait)" run={() => requestRecovery(address!, d, auction)} done={{ title: "Recovery requested", body: "Come back after one day to recover the funds." }} />
      )}
      {isRecipient && at && (
        <TxButton label="Recover the funds" disabled={now < at} run={() => recover(address!, d, auction)} done={{ title: "Funds recovered", body: "The ETH raised (if any) and the LP half of the supply are in your wallet." }} />
      )}
    </div>
  );
}

/** The same inspection report every launch gets, and the Telegram watch. Hidden when the HEXTRACE engine is not reachable. */
export function Hextrace({ token }: { token: Address }) {
  const q = useQuery({
    queryKey: ["hx-find", token],
    queryFn: async () => {
      const r = await fetch(`/hx/find?q=${token}`, { cache: "no-store" });
      if (!r.ok) throw new Error("engine");
      return (await r.json()) as { ids?: string[] };
    },
    refetchInterval: 20_000,
    retry: 1,
  });
  if (q.isError) return null;
  const ids = q.data?.ids ?? [];
  return (
    <div className="lp-card">
      <p className="lp-card-k mono">HEXTRACE report</p>
      {ids.length ? (
        <ul className="hx-links">
          {ids.map((id) => (
            <li key={id}>
              <Link href={`/launch/${id}`} className="lp-more">
                Report {id} →
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hx-sub">{q.isLoading ? "Looking for the report…" : "Not stored yet. HEXTRACE reads a new launch within a block or two."}</p>
      )}
      <p className="lp-alt mono">
        Watch it: send <b>/watch {token}</b> to @{BOT_USERNAME}
      </p>
    </div>
  );
}
