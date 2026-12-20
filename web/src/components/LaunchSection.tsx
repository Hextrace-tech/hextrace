import Link from "next/link";
import { InstantMark, SaleMark } from "./LaunchMarks";
import { Reveal, Words } from "./Motion";

// HEXTRACE Launch on the landing page. No sample tokens: each card states the fixed rules of that way to launch,
// which are the same for every launch and are read from the contracts.
const INSTANT = [
  { k: "Trading starts", v: "in the launch transaction" },
  { k: "Supply", v: "1,000,000,000, all in the pool" },
  { k: "Opening price", v: "≈2.5 ETH for the whole supply" },
  { k: "Your swap fee", v: "0.25% of every trade" },
];
const SALE = [
  { k: "Sale length", v: "30 minutes to 3 days" },
  { k: "Price", v: "one per block, set by the bids" },
  { k: "Target missed", v: "every bidder gets 100% back" },
  { k: "Your swap fee", v: "0.3% of every trade" },
];

export function LaunchSection() {
  return (
    <section className="lsec section" id="launch">
      <div className="wrap">
        <header className="lsec-head">
          <div>
            <p className="eyebrow mono">
              <span aria-hidden>◆</span> HEXTRACE Launch
            </p>
            <Words text={"Launch on Uniswap's own contracts.\n*Two ways* to open."} />
          </div>
          <Reveal as="p" className="sec-lede" delay={120}>
            Open a token that trades in its first block, or sell it first and let the bids set the price. Either way the liquidity is locked for
            good, the swap fees go to the creator, and HEXTRACE takes nothing.
          </Reveal>
        </header>

        <div className="lsec-grid">
          <Reveal className="lsec-card">
            <div className="lsec-id">
              <InstantMark />
              <span>
                <span className="lsec-k mono">Instant launch</span>
                <b>Trades the moment it exists.</b>
              </span>
            </div>
            <dl className="lsec-rows mono">
              {INSTANT.map((r) => (
                <div key={r.k}>
                  <dt>{r.k}</dt>
                  <dd>{r.v}</dd>
                </div>
              ))}
            </dl>
            <p className="lsec-note">Best for a token that should trade right away. The first block is open to anyone; the report shows who took it.</p>
            <Link href="/launchpad/new/instant" className="btn btn-gold btn-sm">
              Start an instant launch
            </Link>
          </Reveal>

          <Reveal className="lsec-card" delay={120}>
            <div className="lsec-id">
              <SaleMark />
              <span>
                <span className="lsec-k mono">Fair launch · sale</span>
                <b>Priced by a sale first, then trades.</b>
              </span>
            </div>
            <dl className="lsec-rows mono">
              {SALE.map((r) => (
                <div key={r.k}>
                  <dt>{r.k}</dt>
                  <dd>{r.v}</dd>
                </div>
              ))}
            </dl>
            <p className="lsec-note">Best for a fair opening price. Everyone filled in the same block pays the same price, and nobody loses ETH if the target is missed.</p>
            <Link href="/launchpad/new/sale" className="btn btn-light btn-sm">
              Start a fair launch
            </Link>
          </Reveal>
        </div>

        <Reveal as="ul" className="lsec-facts" delay={160}>
          <li>
            <b>Liquidity locked for good</b>
            <span>The LP position goes to a contract with no owner and no withdraw function.</span>
          </li>
          <li>
            <b>Swap fees to the creator</b>
            <span>Claimable by the creator&apos;s wallet only. HEXTRACE takes 0%.</span>
          </li>
          <li>
            <b>Same report as every launch</b>
            <span>A launch made here is read and reported exactly like any other on Ethereum.</span>
          </li>
        </Reveal>
      </div>
    </section>
  );
}
