import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import labrador from "../../../public/art/labrador-bradford-1860.jpg";
import { BOT_USERNAME, BrandIcon } from "@/components/Brand";
import { Footer } from "@/components/Closing";
import { type DocsLink, DocsNav } from "@/components/DocsNav";
import { Nav } from "@/components/Nav";

export const metadata: Metadata = {
  title: "Docs · HEXTRACE",
  description: "How HEXTRACE reads Ethereum launches, what each part of a report means, the Telegram watch, coverage, limits and the API.",
};

const LINKS: DocsLink[] = [
  { id: "overview", label: "Overview" },
  { id: "how-it-works", label: "How it works" },
  {
    id: "reading-a-report",
    label: "Reading a report",
    sub: [
      { id: "states", label: "Read, unknown, reverted" },
      { id: "round-trip", label: "Round trip" },
      { id: "pool", label: "The pool, right now" },
      { id: "first-blocks", label: "First three blocks" },
      { id: "hook", label: "Hook flags" },
      { id: "token", label: "Token contract" },
      { id: "funding", label: "Funding trail" },
      { id: "history", label: "Report history" },
    ],
  },
  { id: "telegram", label: "Telegram watch" },
  { id: "coverage", label: "Coverage and limits" },
  { id: "sources", label: "Data sources" },
  { id: "api", label: "API" },
  {
    id: "launch",
    label: "HEXTRACE Launch",
    sub: [
      { id: "launch-instant", label: "Instant launch" },
      { id: "launch-sale", label: "Fair launch (sale)" },
      { id: "launch-fees", label: "Fees for the creator" },
      { id: "launch-contracts", label: "Contracts" },
      { id: "launch-risks", label: "What to know" },
    ],
  },
  {
    id: "founders",
    label: "For founders",
    sub: [
      { id: "presign", label: "Pre-sign check" },
      { id: "proofcard", label: "Proof card" },
    ],
  },
  { id: "glossary", label: "Glossary" },
];

const FLAGS: [number, string, string][] = [
  [13, "beforeInitialize", "Runs before the pool is created."],
  [12, "afterInitialize", "Runs after the pool is created."],
  [11, "beforeAddLiquidity", "Can act before liquidity is added."],
  [10, "afterAddLiquidity", "Can act after liquidity is added."],
  [9, "beforeRemoveLiquidity", "Can act before liquidity is removed, including blocking it."],
  [8, "afterRemoveLiquidity", "Can act after liquidity is removed."],
  [7, "beforeSwap", "Runs before every swap; can change the fee of a dynamic-fee pool."],
  [6, "afterSwap", "Runs after every swap."],
  [5, "beforeDonate", "Runs before a donation to the pool."],
  [4, "afterDonate", "Runs after a donation to the pool."],
  [3, "beforeSwapReturnDelta", "Can change the amounts of a swap before it executes."],
  [2, "afterSwapReturnDelta", "Can take from, or add to, what a swapper receives."],
  [1, "afterAddLiquidityReturnDelta", "Can change what an LP pays when adding liquidity."],
  [0, "afterRemoveLiquidityReturnDelta", "Can change what an LP receives when removing liquidity."],
];

// HEXTRACE Launch: Uniswap's contracts it calls, then the three it deploys (Uniswap's v3.3.0 periphery code, unchanged).
const LAUNCH_CONTRACTS: [string, string, string][] = [
  ["LiquidityLauncher v3.2.0", "0x0000FffFBE8efE702c8703aE3477FF5dE3d319C0", "Uniswap"],
  ["LBPStrategy v4.0.0", "0x00EEF584dB27dF0Ca0eC54EFDb4Ea360B5cb2000", "Uniswap"],
  ["CCA factory v2.1.0", "0x000000001F26a0044BaA66024e7b6599c61963F8", "Uniswap"],
  ["UERC20Factory v2.0.0", "0x000000e200088D55C39a11F609E5F667729ad49b", "Uniswap"],
  ["Creator vault (UERC20BeneficiaryVault)", "0x67C08807cf307ce4ee778d5AABCD25Bf25C666C6", "HEXTRACE, Uniswap code"],
  ["FeeSplitter", "0x38b3EAb1Dd9aC3a3089BBC29545F924f33cdd8f1", "HEXTRACE, Uniswap code"],
  ["InstantLaunchStrategy", "0x04368ff2083177b1c429a8FEf36Da5CC18E86955", "HEXTRACE, Uniswap code"],
];

const CONTRACTS: [string, string][] = [
  ["Uniswap v4 PoolManager", "0x000000000004444c5dc75cB358380D2e3dE08A90"],
  ["Uniswap v4 StateView", "0x7fFE42C4a5DEeA5b0feC41C94C136Cf115597227"],
  ["Universal Router (v4)", "0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af"],
  ["Permit2", "0x000000000022D473030F116dDEE9F6B43aC78BA3"],
  ["Uniswap v2 Factory", "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f"],
  ["Uniswap v3 Factory", "0x1F98431c8aD98523631AE4a59f267346ea31F984"],
  ["Uniswap CCA Factory", "0x000000001F26a0044BaA66024e7b6599c61963F8"],
  ["WETH", "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"],
  ["Multicall3", "0xcA11bde05977b3631167028862bE2a173976CA11"],
];

export default function DocsPage() {
  return (
    <>
      <Nav solid />
      <main className="page docs-page">
        <section className="docs-head">
          <div className="docs-art" aria-hidden>
            <Image src={labrador} alt="" fill sizes="100vw" placeholder="blur" className="docs-img" />
            <div className="docs-veil" />
          </div>
          <div className="wrap docs-head-inner">
            <p className="eyebrow mono">
              <span aria-hidden>◆</span> Documentation
            </p>
            <h1 className="page-title">
              How HEXTRACE <em>reads a launch.</em>
            </h1>
            <p className="sec-lede">
              What the engine looks at, what every line of a report means, how the Telegram watch works, and where its limits are.
            </p>
            <div className="docs-quick">
              <Link href="/launches" className="btn btn-light btn-sm">
                Live launches
              </Link>
              <a href={`https://t.me/${BOT_USERNAME}`} target="_blank" rel="noreferrer" className="btn btn-sm btn-ghost">
                <BrandIcon name="telegram" size={16} /> @{BOT_USERNAME}
              </a>
            </div>
          </div>
        </section>

        <div className="wrap docs-grid">
          <DocsNav links={LINKS} />

          <article className="docs-body">
            <section id="overview">
              <h2>Overview</h2>
              <p>
                HEXTRACE is a read-only inspection report for every new token launch on Ethereum mainnet. It finds new Uniswap v2, v3 and v4
                pools and Uniswap CCA auctions as they land, runs a fixed set of readings on each one, and publishes the results as facts
                pinned to a block.
              </p>
              <p>It does not hold funds, take fees from launches, ask for signatures, give advice, or label people. Every reading ends in one of three states, and a value that could not be read is shown as unknown, never as clear.</p>
              <div className="docs-cards">
                <div>
                  <b>For traders</b>
                  <span>One page per launch before you buy: the sell test, the pool, the first buyers, the hook and the creator&apos;s funding.</span>
                </div>
                <div>
                  <b>For founders</b>
                  <span>The same neutral report your buyers read, from the first block, a pre-sign check before launching here, and a proof card to share.</span>
                </div>
                <div>
                  <b>For bots and wallets</b>
                  <span>The same facts as JSON, with unknown kept apart from zero.</span>
                </div>
              </div>
            </section>

            <section id="how-it-works">
              <h2>How it works</h2>
              <ol className="steps">
                <li>
                  <b>A pool is created.</b> Someone initialises a Uniswap pool or opens a CCA auction in block N.
                </li>
                <li>
                  <b>The indexer finds it.</b> Every few seconds the engine reads the newest blocks with one log query covering the v4
                  PoolManager, the v2 and v3 factories and the CCA factory. Launches sent through private relays are found too, because they
                  land in blocks like any other.
                </li>
                <li>
                  <b>The first report is written.</b> Within a block or two, all readings run against the latest block and are stored.
                </li>
                <li>
                  <b>A second report follows.</b> About 20 blocks (four minutes) later every reading runs again, so a fee that switches on
                  or liquidity that moves shows up as a change.
                </li>
                <li>
                  <b>Watched launches keep being read.</b> A launch someone watches on Telegram is read again every 25 blocks, and the bot
                  writes only when a fact changes.
                </li>
              </ol>
              <pre className="docs-diagram mono">{`Ethereum block  →  indexer (log query)  →  report (readings, pinned to block)
                                             ↓                ↓
                                   live list /launches   report /launch/[id]
                                             ↓
                                   re-read after 20 blocks · every 25 blocks if watched
                                             ↓
                                   Telegram message when a fact changes`}</pre>
            </section>

            <section id="reading-a-report">
              <h2>Reading a report</h2>
              <p>
                A report has a header and six readings. The header names the token, the pool, the launch transaction and the block every
                fact below was read at, with its hash. Each fact also names the RPC that answered, so it can be asked again.
              </p>

              <h3 id="states">Read, unknown, reverted</h3>
              <table className="docs-table">
                <tbody>
                  <tr>
                    <td>
                      <i className="dot dot-read" /> read
                    </td>
                    <td>The value was read from the chain at the pinned block.</td>
                  </tr>
                  <tr>
                    <td>
                      <i className="dot dot-unknown" /> unknown
                    </td>
                    <td>
                      The value could not be read: the RPC refused, the method is missing, or the pattern was not found. A check can prove
                      that something is there; it cannot prove that something is absent. Unknown is never a pass.
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <i className="dot dot-revert" /> reverted
                    </td>
                    <td>A simulated call failed, or a buy returned no tokens. The step and the reason are shown.</td>
                  </tr>
                </tbody>
              </table>

              <h3 id="round-trip">Round trip</h3>
              <p>
                A test wallet buys with 0.05 ETH, approves the token to Permit2, and sells everything it received back, all through the
                Universal Router, the path a normal user takes. It runs in one <code>eth_simulateV1</code> call: nothing is signed, no funds
                move, and the chain is not touched. It runs at the next block and again 5, 10 and 20 blocks later.
              </p>
              <ul>
                <li>
                  <b>Round-trip loss</b> is the share of the 0.05 ETH that did not come back. It includes the LP fee, any token tax and any
                  hook fee. A buy followed by a sell of the same size cancels most price impact, so the number is mostly fees.
                </li>
                <li>
                  <b>Also received value</b> lists addresses other than the trader, the router and the pool that received ETH or tokens
                  during the trade, for example a hook&apos;s fee recipient.
                </li>
                <li>
                  <b>Works</b> means the round trip worked for one test wallet at that block and size. A token can treat other wallets,
                  later blocks or larger amounts differently.
                </li>
                <li>Pools paired with USDC, USDT or DAI, and v4 pools paired with WETH, are not simulated yet.</li>
              </ul>

              <h3 id="pool">The pool, right now</h3>
              <p>
                Active liquidity at the current price (v3, v4), the ETH or WETH sitting in the pool (v2, v3), and for v4 the LP fee in force
                this block, read through StateView. Zero active liquidity means nothing is available at the current price: a trade only fills if liquidity sits further along the curve, at a worse price. A v2 pair with almost no
                WETH left lets a round trip &quot;work&quot; only because the trader gets their own ETH back. Read the round trip and the
                pool together.
              </p>

              <h3 id="first-blocks">First three blocks</h3>
              <p>
                Wallets that received the token out of the pool in the launch block and the two after it, with their share of total supply.
                A wallet is the sender of the buying transaction, never a router address, so buys through bots and aggregators are credited
                to the wallet that signed.
              </p>

              <h3 id="hook">Hook flags</h3>
              <p>
                A Uniswap v4 hook declares what it can do in the lowest 14 bits of its address. The report lists all fourteen, plus the
                pool&apos;s fee field: <code>0x800000</code> means a dynamic fee the hook can set at any time, with no cap visible from
                the pool key. The four <em>ReturnDelta</em> flags let a hook change the amounts a trader or LP receives.
              </p>
              <table className="docs-table docs-flags">
                <thead>
                  <tr>
                    <th>Bit</th>
                    <th>Flag</th>
                    <th>What it allows</th>
                  </tr>
                </thead>
                <tbody>
                  {FLAGS.map(([bit, name, what]) => (
                    <tr key={bit} className={bit <= 3 ? "is-delta" : ""}>
                      <td className="mono">{bit}</td>
                      <td className="mono">{name}</td>
                      <td>{what}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h3 id="token">Token contract</h3>
              <ul>
                <li>
                  <b>Code:</b> size, and whether the code contains <code>DELEGATECALL</code>, <code>SELFDESTRUCT</code>,{" "}
                  <code>CREATE2</code>, <code>CREATE</code> or <code>CALLCODE</code> as instructions (data bytes and the metadata tail are
                  skipped).
                </li>
                <li>
                  <b>Functions found:</b> 25 watched selectors such as <code>mint</code>, <code>blacklist</code>, <code>setFee</code>,{" "}
                  <code>enableTrading</code>. Finding one means it appears in the code; not finding one proves nothing.
                </li>
                <li>
                  <b>owner():</b> the current owner. The zero address reads as ownership renounced.
                </li>
                <li>
                  <b>Proxy slots:</b> the EIP-1967 implementation, admin and beacon slots and the EIP-1822 slot. A set slot proves an
                  upgradeable proxy; empty slots stay unknown, because a custom proxy cannot be ruled out.
                </li>
              </ul>

              <h3 id="funding">Funding trail</h3>
              <p>
                The token creator&apos;s first incoming ETH, followed up to three wallets back through Etherscan. The trail stops at a
                named exchange, mixer or bridge, because past that point the money is not one person&apos;s. A wallet not on the list stays
                &quot;Unnamed wallet&quot;: HEXTRACE does not guess who someone is.
              </p>

              <h3 id="history">Report history</h3>
              <p>
                Every report stays stored. The history lists each block a launch was read at, and which facts differ from the previous
                report.
              </p>
            </section>

            <section id="telegram">
              <h2>Telegram watch</h2>
              <p>
                <a href={`https://t.me/${BOT_USERNAME}`} target="_blank" rel="noreferrer">
                  @{BOT_USERNAME}
                </a>{" "}
                re-reads a launch every few minutes and writes only when a fact changes.
              </p>
              <table className="docs-table">
                <tbody>
                  <tr>
                    <td className="mono">/watch &lt;tx, token or pool&gt;</td>
                    <td>Start watching a launch. The launch id from a report URL works too, e.g. /watch 26650835-200.</td>
                  </tr>
                  <tr>
                    <td className="mono">/unwatch &lt;id&gt;</td>
                    <td>Stop watching.</td>
                  </tr>
                  <tr>
                    <td className="mono">/list</td>
                    <td>Launches you watch, with links to their reports.</td>
                  </tr>
                  <tr>
                    <td className="mono">/help</td>
                    <td>What the bot does.</td>
                  </tr>
                </tbody>
              </table>
              <p>A message is sent when, between two readings:</p>
              <ul>
                <li>active liquidity falls to zero or by more than half;</li>
                <li>the LP fee in force changes;</li>
                <li>a proxy implementation (token or hook) changes or appears;</li>
                <li>
                  <code>owner()</code> or total supply changes;
                </li>
                <li>the simulated sell starts or stops reverting, or its loss moves by 2 points or more.</li>
              </ul>
              <p>Every message names its block. There are no price alerts and no advice.</p>
            </section>

            <section id="coverage">
              <h2>Coverage and limits</h2>
              <table className="docs-table">
                <tbody>
                  <tr>
                    <td>Chain</td>
                    <td>Ethereum mainnet (chain 1).</td>
                  </tr>
                  <tr>
                    <td>Launches found</td>
                    <td>Uniswap v2 pairs, v3 pools, v4 pools (with or without a hook) and CCA auctions, public or private.</td>
                  </tr>
                  <tr>
                    <td>Round trip simulated</td>
                    <td>v4 pools paired with native ETH; v2 and v3 pools paired with WETH.</td>
                  </tr>
                  <tr>
                    <td>Not yet</td>
                    <td>Simulation for stablecoin pairs and WETH-paired v4 pools; analysis of CCA auctions; one-click re-run in the browser.</td>
                  </tr>
                  <tr>
                    <td>Never</td>
                    <td>Verdicts, scores, labels about people, holding funds, signing for anyone.</td>
                  </tr>
                </tbody>
              </table>
            </section>

            <section id="sources">
              <h2>Data sources</h2>
              <div className="docs-logos">
                <span>
                  <BrandIcon name="ethereum" size={22} /> Ethereum mainnet
                </span>
                <span>
                  <BrandIcon name="uniswap" size={22} /> Uniswap contracts
                </span>
                <span>
                  <BrandIcon name="alchemy" size={20} /> Alchemy RPC
                </span>
                <span>
                  <BrandIcon name="etherscan" size={22} /> Etherscan API
                </span>
                <span>
                  <BrandIcon name="telegram" size={20} /> Telegram Bot API
                </span>
              </div>
              <p>
                Chain data comes from several Ethereum RPC nodes in rotation (Alchemy, PublicNode, dRPC, 1RPC). A node that cannot serve a
                request is skipped; when none can, the fact is unknown. The funding trail uses the Etherscan API. The contracts HEXTRACE
                reads and routes through:
              </p>
              <table className="docs-table docs-contracts">
                <tbody>
                  {CONTRACTS.map(([name, addr]) => (
                    <tr key={addr}>
                      <td>{name}</td>
                      <td className="mono">{addr}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section id="api">
              <h2>API</h2>
              <p>
                The engine serves a small read-only JSON API. It runs next to the engine today; public, pay-per-call access comes later.
                Numbers that can exceed 2<sup>53</sup> are decimal strings.
              </p>
              <table className="docs-table">
                <tbody>
                  <tr>
                    <td className="mono">GET /api/status</td>
                    <td>Indexer head, queue, counts, which RPC hosts are used.</td>
                  </tr>
                  <tr>
                    <td className="mono">GET /api/launches?limit=50&amp;before=BLOCK</td>
                    <td>Newest launches with the summary of their latest report.</td>
                  </tr>
                  <tr>
                    <td className="mono">GET /api/launch/ID</td>
                    <td>One launch: latest report, previous report, history.</td>
                  </tr>
                  <tr>
                    <td className="mono">GET /api/find?q=…</td>
                    <td>Find by launch tx hash, token, pool or v4 pool ID. An unknown launch tx is read from the chain and reported on.</td>
                  </tr>
                </tbody>
              </table>
              <pre className="docs-code mono">{`{
  "launch": { "id": "26650215-299", "protocol": "uniswap-v4", "token": "0xF19b…E8F8", … },
  "report": {
    "pin": { "number": "26650414", "hash": "0x…" },
    "facts": {
      "sell.n+0":   { "state": "read", "value": { "lossBps": 199, … }, "source": "eth.drpc.org" },
      "hook.flags": { "state": "read", "value": { "bits": 10444, "set": [ … ] } },
      "token.proxy": { "state": "unknown", "note": "No standard proxy slot is set. …" }
    }
  }
}`}</pre>
            </section>

            <section id="launch">
              <h2>HEXTRACE Launch</h2>
              <p>
                A page for launching a token on Uniswap&apos;s own contracts, in one of two ways. Either way the liquidity is locked for good,
                the swap fees go to the creator, and HEXTRACE takes 0%. A launch made here is read and reported exactly like any other launch
                on Ethereum. Start at <Link href="/launchpad">Launch</Link>; a creator sees their tokens and fees under{" "}
                <Link href="/launchpad/mine">Your launches</Link>.
              </p>

              <h3 id="launch-instant">Instant launch</h3>
              <p>The token trades in the transaction that creates it. Everything below is fixed by Uniswap&apos;s InstantLaunchStrategy.</p>
              <table className="docs-table">
                <tbody>
                  <tr>
                    <td>Supply</td>
                    <td>1,000,000,000 tokens, 18 decimals. All of it goes into the pool; the creator receives none.</td>
                  </tr>
                  <tr>
                    <td>Pool</td>
                    <td>Uniswap v4, native ETH / token, 0.25% fee, tick spacing 25, no hook.</td>
                  </tr>
                  <tr>
                    <td>Opening price</td>
                    <td>Tick 198,050 (the value Uniswap uses on Robinhood Chain): about 2.5 ETH for the whole supply.</td>
                  </tr>
                  <tr>
                    <td>Liquidity</td>
                    <td>The supply is one single-sided LP position below the opening price. Buyers move the price up through it.</td>
                  </tr>
                  <tr>
                    <td>First block</td>
                    <td>Open to anyone, bots included. The report&apos;s first-blocks reading shows how much of the supply they took.</td>
                  </tr>
                </tbody>
              </table>

              <h3 id="launch-sale">Fair launch (sale)</h3>
              <p>
                Half the supply is sold in Uniswap&apos;s Continuous Clearing Auction (CCA) before the token trades. A bid is a budget and a max
                price. Each block sells its share of the supply at one clearing price, and every bid filled in that block pays that price. A bid
                stays in while its max price is above the clearing price; once the price passes it, the rest of its ETH is not used.
              </p>
              <table className="docs-table">
                <tbody>
                  <tr>
                    <td>The creator sets</td>
                    <td>Name, symbol, supply, start (10 min to 1 day), length (30 min to 3 days), starting price and a target in ETH.</td>
                  </tr>
                  <tr>
                    <td>Target reached</td>
                    <td>
                      All the ETH raised and the other half of the supply become a full-range Uniswap v4 pool at the final price (0.3% fee, no
                      hook). Anyone can trigger this step a few blocks after the end. Bidders settle and claim their tokens on the sale page.
                    </td>
                  </tr>
                  <tr>
                    <td>Target missed</td>
                    <td>No pool is made. Every bidder takes back 100% of their ETH. Unsold sale tokens go to the burn address.</td>
                  </tr>
                  <tr>
                    <td>Rule check</td>
                    <td>Every sale page reads 23 settings back from the chain (sale, pool and lock, token) and shows pass, fail or unknown.</td>
                  </tr>
                </tbody>
              </table>

              <h3 id="launch-fees">Fees for the creator</h3>
              <p>
                Every LP position goes to the FeeSplitter, a contract with no owner and no function to withdraw liquidity. Swap fees build up in
                the pool. Anyone can move them into the vault (&ldquo;Collect new fees&rdquo;); only the token&apos;s creator can then claim
                them to their wallet. The vault knows the creator from the token itself: UERC20 stores a fingerprint of the wallet that launched
                it, which cannot be changed. HEXTRACE receives nothing from these fees.
              </p>

              <h3 id="launch-contracts">Contracts</h3>
              <table className="docs-table docs-contracts">
                <tbody>
                  {LAUNCH_CONTRACTS.map(([name, addr, who]) => (
                    <tr key={addr}>
                      <td>
                        {name}
                        <br />
                        <span className="c-faint">{who}</span>
                      </td>
                      <td className="mono">{addr}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                The three contracts HEXTRACE deploys are Uniswap&apos;s liquidity-launcher v3.3.0 code, unchanged, sent through the public CREATE2
                deployer, so their addresses follow from the code and are the same everywhere. They were tested end to end on a fork of
                Ethereum: both kinds of launch, bids, refunds, the pool step, a swap, and a fee claim.
              </p>

              <h3 id="launch-risks">What to know</h3>
              <ul>
                <li>
                  <b>Audits.</b> CCA v2.0.0 was audited by OpenZeppelin and Spearbit (June 2026); v2.1.0 adds only an Arbitrum fix.
                  Uniswap&apos;s listed Liquidity Launcher audits cover up to v3.0.0. No audit is listed for LBPStrategy v4.0.0 or for the v3.3.0
                  periphery contracts.
                </li>
                <li>
                  <b>If a sale&apos;s pool cannot be made.</b> LBPStrategy v4.0.0 lets only the launch&apos;s recipient, the creator&apos;s
                  wallet, recover the ETH raised and the LP tokens, after a one-day wait. Bidders keep what they bought.
                </li>
                <li>
                  <b>Uniswap&apos;s protocol fee.</b> On Ethereum, Uniswap has set a v4 protocol fee controller, which can take part of the swap
                  fee of any v4 pool, these included.
                </li>
                <li>
                  <b>Not a verdict.</b> A launch made here is not a safe token. The report shows facts; the decision stays with the reader.
                </li>
              </ul>
            </section>

            <section id="founders">
              <h2>For founders</h2>
              <p>
                You can launch on HEXTRACE Launch, or anywhere else: every launch gets the same neutral report within a block or two, and anyone
                can watch it on Telegram.
              </p>

              <h3 id="presign">Pre-sign check</h3>
              <p>
                On the HEXTRACE Launch create pages, the exact transaction the Sign button would send runs first on a copy of Ethereum&apos;s
                current state, through a public node&apos;s simulator (<code>eth_simulateV1</code>). Nothing is signed or sent, and it runs from
                your own browser. It reads back where the supply went, who holds the LP position and the pool&apos;s settings, then plays the
                first users: a 0.05 ETH buy and sell for an instant launch, a 0.01 ETH bid and its refund for a sale. Each row is pass, fail or
                unknown; signing is turned off while a row fails (the gas row only warns). The simulator looks at most 250 blocks (about 50
                minutes) ahead, so the bid test runs only for a sale that opens within that, and the refund test only for one that also ends
                within it.
              </p>

              <h3 id="proofcard">Proof card</h3>
              <p>
                Every report has a card: six readings (the test trade now and 20 blocks later, liquidity at the current price, the first three
                blocks, the hook, the creator&apos;s funding) and the block they were read at. Open it with <b>Proof card</b> on a report, or at{" "}
                <code>/launch/&lt;id&gt;/card</code>. Its link previews as the card on X and Telegram, and the image can be downloaded. When
                HEXTRACE reads the launch again, the card follows the newest reading. It states readings, not a verdict.
              </p>

              <p>Coming next:</p>
              <ul>
                <li>
                  <b>Declarations:</b> state an LP lock, vesting or first-block rule before launch; each one is checked at the launch block
                  and later, and shown on the proof card next to what the chain recorded.
                </li>
                <li>
                  <b>Pre-sign check for any launch:</b> paste a launch transaction made elsewhere and see the same readings run on it first.
                </li>
              </ul>
            </section>

            <section id="glossary">
              <h2>Glossary</h2>
              <dl className="docs-gloss">
                <dt>Block pin</dt>
                <dd>The block number and hash every fact in a report was read at.</dd>
                <dt>Hook</dt>
                <dd>A contract attached to a Uniswap v4 pool that runs code around swaps and liquidity changes.</dd>
                <dt>ReturnDelta</dt>
                <dd>A hook permission that lets the hook change the amounts a trader or LP receives.</dd>
                <dt>Dynamic fee</dt>
                <dd>A v4 pool whose LP fee the hook sets, marked by the fee field 0x800000.</dd>
                <dt>Proxy</dt>
                <dd>A contract that forwards calls to another (the implementation), which can be swapped later.</dd>
                <dt>Round-trip loss</dt>
                <dd>What a buy followed by a full sell loses, as a share of the ETH spent.</dd>
                <dt>CCA</dt>
                <dd>Uniswap&apos;s Continuous Clearing Auction, a fair-launch auction that seeds a pool when it ends.</dd>
              </dl>
            </section>
          </article>
        </div>
      </main>
      <Footer />
    </>
  );
}
