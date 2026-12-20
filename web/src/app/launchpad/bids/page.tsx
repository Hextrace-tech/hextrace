"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { NeedsDeploy, Notice, useClient } from "@/components/launchpad/ui";
import type { Deployment } from "@/lib/launch/net";
import { fmtEth, fmtPrice, fmtToken } from "@/lib/launch/price";
import { listLaunches, myBids } from "@/lib/launch/reads";

export default function MyBidsPage() {
  return (
    <>
      <nav className="lp-crumbs mono" aria-label="Breadcrumb">
        <Link href="/launchpad">Launch</Link>
        <span aria-hidden>/</span>
        <span className="c-faint">My bids</span>
      </nav>
      <section className="page-head hx-launch-head">
        <h1 className="page-title">
          Every bid from this wallet, <em>in one place.</em>
        </h1>
        <p className="sec-lede">Read straight from the chain. Settle bids, take back ETH and claim tokens on each sale&apos;s page.</p>
      </section>
      <NeedsDeploy>{(d) => <All d={d} />}</NeedsDeploy>
    </>
  );
}

function All({ d }: { d: Deployment }) {
  const c = useClient();
  const { address } = useConnection();
  const q = useQuery({
    queryKey: ["allmybids", address],
    enabled: !!address,
    queryFn: async () => {
      const launches = await listLaunches(c, d);
      const rows = await Promise.all(launches.map(async (l) => ({ l, bids: await myBids(c, l.auction, address!, l.startBlock > 5000n ? l.startBlock - 5000n : 0n) })));
      return rows.filter((r) => r.bids.length > 0);
    },
  });
  if (!address) return <Notice>Connect a wallet to see its bids (top right).</Notice>;
  if (q.isLoading) return <p className="hx-sub">Looking for your bids in every sale…</p>;
  if (!q.data?.length)
    return (
      <p className="feed-empty">
        This wallet has not bid in a HEXTRACE Launch sale. <Link href="/launchpad">See the launches →</Link>
      </p>
    );
  return (
    <div className="lt-table hx-bids-all" role="table" aria-label="Your bids">
      <div className="lt-row lt-head mono" role="row">
        <span role="columnheader">Sale</span>
        <span role="columnheader">Budget</span>
        <span role="columnheader">Max price</span>
        <span role="columnheader">Result</span>
      </div>
      {q.data.flatMap(({ l, bids }) =>
        bids.map((b) => (
          <Link key={`${l.auction}-${String(b.id)}`} href={`/launchpad/auction?a=${l.auction}`} className="lt-row lt-item" role="row">
            <span className="lt-name" role="cell">
              <span className="lt-line1">
                <b>
                  {l.symbol}
                  <span className="c-faint">/ETH</span>
                </b>
                <span className="lt-chip mono">#{String(b.id)}</span>
              </span>
              <span className="lt-line2">
                <span className="lt-detail">{l.name}</span>
              </span>
            </span>
            <span className="lt-num" role="cell">
              <b>{fmtEth(b.amount)} ETH</b>
            </span>
            <span className="lt-num" role="cell">
              <b>{fmtPrice(b.maxPrice)}</b>
              <small className="c-faint">ETH per token</small>
            </span>
            <span className="lt-num" role="cell">
              {b.exitedBlock > 0n ? (
                <>
                  <b>
                    {fmtToken(b.exit?.tokens ?? b.tokensFilled)} {l.symbol}
                  </b>
                  <small className="c-faint">
                    {fmtEth(b.exit?.refund ?? 0n)} ETH back · {b.claimed ? "claimed" : "not claimed yet"}
                  </small>
                </>
              ) : (
                <span className="lt-pill pill-gold">
                  <i aria-hidden /> Open
                </span>
              )}
            </span>
          </Link>
        )),
      )}
    </div>
  );
}
