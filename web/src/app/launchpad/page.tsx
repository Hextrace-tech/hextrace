import type { Metadata } from "next";
import Link from "next/link";
import { Board } from "@/components/launchpad/Board";
import { INSTANT, RULES } from "@/lib/launch/config";

export const metadata: Metadata = { title: "Launch · HEXTRACE" };

// Two ways to open a token, side by side. Every line is a fixed rule of the contracts, not a promise.
const COMPARE: { k: string; instant: string; sale: string }[] = [
  { k: "Trading starts", instant: "In the launch transaction", sale: "When the sale ends (30 min to 3 days)" },
  { k: "Opening price", instant: "Fixed: about 2.5 ETH for the whole supply", sale: "Set by the bids; everyone in a block pays the same" },
  { k: "First block", instant: "Open to anyone, bots included", sale: "Bids in the same block pay the same price" },
  { k: "Supply", instant: "1,000,000,000, all of it in the pool", sale: "You choose; half sold, half paired in the pool" },
  { k: "Liquidity", instant: "Whole supply as one-sided LP, locked for good", sale: "All the ETH raised plus half the supply, locked for good" },
  { k: "If nobody comes", instant: "The token trades with no buyers", sale: "Target missed: every bidder takes back 100%" },
  { k: "Your swap fee", instant: `${INSTANT.lpFee / 10_000}% of every swap`, sale: `${RULES.poolFee / 10_000}% of every swap` },
  { k: "Gas for you", instant: "About 2.2 M gas", sale: "About 6 M gas" },
];

export default function LaunchpadPage() {
  return (
    <>
      <section className="page-head hx-launch-head">
        <p className="eyebrow mono">
          <span aria-hidden>◆</span> Launch on Ethereum
        </p>
        <h1 className="page-title">
          Launch a token. <em>Pick how it opens.</em>
        </h1>
        <p className="sec-lede">
          Two ways, both on Uniswap&apos;s own contracts. Either way the liquidity is locked for good, the swap fees go to you, and HEXTRACE takes
          nothing.
        </p>
      </section>

      <section className="hx-modes" aria-label="Choose a launch type">
        <Link className="hx-mode" href="/launchpad/new/instant">
          <span className="hx-mode__k mono">Instant launch</span>
          <span className="hx-mode__h">Trades the moment it exists.</span>
          <span className="hx-mode__p">The whole supply goes straight into a Uniswap pool at a fixed opening price. Anyone can buy in the same block.</span>
          <span className="hx-mode__best">
            <b>Best for</b> tokens that should trade right away.
          </span>
          <span className="hx-mode__facts mono">
            <i>1 signature</i>
            <i>{INSTANT.lpFee / 10_000}% swap fee to you</i>
            <i>≈2.2 M gas</i>
          </span>
          <span className="btn btn-gold hx-mode__go">Start an instant launch →</span>
        </Link>
        <Link className="hx-mode" href="/launchpad/new/sale">
          <span className="hx-mode__k mono">Fair launch · sale</span>
          <span className="hx-mode__h">Priced by a sale first, then trades.</span>
          <span className="hx-mode__p">Half the supply is sold block by block at one price per block. Then the ETH raised becomes the pool. Miss the target and every bidder is refunded.</span>
          <span className="hx-mode__best">
            <b>Best for</b> a fair opening price, with a refund if nobody comes.
          </span>
          <span className="hx-mode__facts mono">
            <i>1 signature</i>
            <i>{RULES.poolFee / 10_000}% swap fee to you</i>
            <i>≈6 M gas</i>
          </span>
          <span className="btn btn-light hx-mode__go">Start a fair launch →</span>
        </Link>
      </section>

      <details className="hx-fold">
        <summary>Compare the two, line by line</summary>
        <div className="hx-compare">
          <div className="hx-compare__row hx-compare__row--head mono">
            <span />
            <span>Instant launch</span>
            <span>Fair launch</span>
          </div>
          {COMPARE.map((r) => (
            <div key={r.k} className="hx-compare__row">
              <span className="hx-compare__k">{r.k}</span>
              <span>{r.instant}</span>
              <span>{r.sale}</span>
            </div>
          ))}
        </div>
      </details>

      <div className="hx-board-head">
        <h2>Launched here</h2>
        <p className="mono c-faint">
          Click a row to bid in a sale, or to see a token&apos;s pool and fees. Launched one yourself? <Link href="/launchpad/mine">Your launches →</Link>
        </p>
      </div>
      <Board />

      <details className="hx-fold" id="risks">
        <summary>What is checked, and what is not</summary>
        <dl className="lp-rows hx-fold__body">
          <div className="lp-row">
            <dt>Uniswap&apos;s contracts</dt>
            <dd>
              Liquidity Launcher v3.2.0, Continuous Clearing Auction v2.1.0, LBPStrategy v4.0.0 and UERC20 v2.0.0, at the addresses Uniswap lists.
              CCA v2.0.0 was audited by OpenZeppelin and Spearbit (June 2026); v2.1.0 adds only an Arbitrum fix. Uniswap&apos;s listed Liquidity
              Launcher audits cover up to v3.0.0, and no audit is listed for LBPStrategy v4.0.0.
            </dd>
          </div>
          <div className="lp-row">
            <dt>Deployed by HEXTRACE</dt>
            <dd>
              Three contracts: the FeeSplitter that holds every LP position, the vault that pays the creators, and the InstantLaunchStrategy. All
              three are Uniswap&apos;s own code (liquidity-launcher v3.3.0), unchanged, with no owner and no admin key, tested end to end on a fork of
              Ethereum.
            </dd>
          </div>
          <div className="lp-row">
            <dt>Instant launches</dt>
            <dd>The first block is open to anyone, bots included. The HEXTRACE report shows what share of the supply the first buyers took.</dd>
          </div>
          <div className="lp-row">
            <dt>If a sale&apos;s pool cannot be made</dt>
            <dd>Only the creator can recover the ETH raised and the LP tokens, after a one-day wait set by LBPStrategy. Bidders keep what they bought.</dd>
          </div>
          <div className="lp-row">
            <dt>Uniswap&apos;s protocol fee</dt>
            <dd>On Ethereum, Uniswap has set a protocol fee controller for v4 pools, which can take part of the swap fee of these pools too.</dd>
          </div>
          <div className="lp-row">
            <dt>Not a verdict</dt>
            <dd>A launch made here is not a safe token. The report shows facts; the decision stays with you.</dd>
          </div>
        </dl>
      </details>
    </>
  );
}
