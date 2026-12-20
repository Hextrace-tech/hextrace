import { HOOK_FLAGS, SELL_RUNS } from "@/lib/sample";
import { type BrandName, BrandIcon } from "./Brand";
import { LiveBlock } from "./LiveBlock";
import { Reveal, Words } from "./Motion";

// What the engine actually reads today: the chain, Uniswap's contracts, the RPCs and Etherscan it asks, the bot it talks through.
const READS: { name: string; brand?: BrandName }[] = [
  { name: "Ethereum mainnet", brand: "ethereum" },
  { name: "Uniswap v4", brand: "uniswap" },
  { name: "Uniswap v3", brand: "uniswap" },
  { name: "Uniswap v2", brand: "uniswap" },
  { name: "Uniswap CCA", brand: "uniswap" },
  { name: "Alchemy", brand: "alchemy" },
  { name: "Etherscan", brand: "etherscan" },
  { name: "Telegram", brand: "telegram" },
  { name: "eth_simulateV1" },
  { name: "PublicNode" },
  { name: "dRPC" },
];

// The pairs it prices, and the named stops of the funding trail.
const TRACKS: { name: string; brand?: BrandName }[] = [
  { name: "ETH pairs", brand: "ethereum" },
  { name: "WETH pairs", brand: "weth" },
  { name: "USDC pairs", brand: "usdc" },
  { name: "USDT pairs", brand: "usdt" },
  { name: "DAI pairs", brand: "dai" },
  { name: "Binance", brand: "binance" },
  { name: "Coinbase", brand: "coinbase" },
  { name: "Base bridge", brand: "base" },
  { name: "Arbitrum bridge", brand: "arbitrum" },
  { name: "Optimism bridge", brand: "optimism" },
];

function Row({ items, reverse = false }: { items: typeof READS; reverse?: boolean }) {
  return (
    <div className="marquee">
      <div className={`marquee-track ${reverse ? "is-reverse" : ""}`}>
        {[...items, ...items].map((s, i) => (
          <span className="source" key={i} aria-hidden={i >= items.length}>
            {s.brand ? <BrandIcon name={s.brand} size={22} /> : <span className="source-dot" aria-hidden />}
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Sources() {
  return (
    <section className="sources" aria-label="What HEXTRACE reads from">
      <p className="sources-head mono">Reads from</p>
      <Row items={READS} />
      <p className="sources-head mono sources-head-2">Prices and traces</p>
      <Row items={TRACKS} reverse />
    </section>
  );
}

export function Proofs() {
  return (
    <section className="proofs section">
      <div className="wrap">
        <header className="sec-head center">
          <Words text={"Facts you can *re-check*,\nnot scores you have to *trust*."} />
          <Reveal as="p" className="sec-lede" delay={120}>
            Most scanners hand you a number. HEXTRACE hands you what happened on-chain, at which block, and the button to run it
            again yourself.
          </Reveal>
        </header>

        <div className="proof-grid">
          <Reveal className="card card-route" delay={0}>
            <div className="card-ui">
              <div className="ui-head mono">
                <span>Round trip · 0.05 ETH</span>
                <span className="c-faint">Loss</span>
              </div>
              <ul className="route">
                {SELL_RUNS.map((r) => (
                  <li key={r.at}>
                    <span className="pill mono">{r.at}</span>
                    <span className="route-arrow" aria-hidden>
                      buy → approve → sell
                    </span>
                    <span className="route-ok mono">
                      <i aria-hidden /> {r.result}
                    </span>
                    <span className="mono route-loss">{r.loss.toFixed(1)}%</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="card-text">
              <h3>The sell, simulated across blocks</h3>
              <p>
                One simulation chains buy, approve and sell, then runs again 5, 10 and 20 blocks later. A tax that wakes up after launch
                shows up as a rising loss, or as a revert with its reason.
              </p>
            </div>
          </Reveal>

          <Reveal className="card card-hook" delay={120}>
            <div className="card-ui">
              <div className="ui-head mono">
                <span>Hook address · low 14 bits</span>
                <span className="c-faint">fee 0x800000</span>
              </div>
              <div className="bits" role="list">
                {HOOK_FLAGS.map((f) => (
                  <span key={f.bit} role="listitem" className={`bit ${f.on ? "on" : ""} ${f.delta ? "delta" : ""}`} title={f.name}>
                    <b className="mono">{f.bit}</b>
                  </span>
                ))}
              </div>
              <p className="bits-legend mono">
                <span>
                  <i className="lg-on" aria-hidden /> callback set
                </span>
                <span>
                  <i className="lg-delta" aria-hidden /> can change amounts
                </span>
              </p>
            </div>
            <div className="card-text">
              <h3>The hook, decoded in full</h3>
              <p>
                All fourteen permission bits, the dynamic-fee flag and the proxy slots. A pool can take a fee without any delta flag,
                so the fee field is read too.
              </p>
            </div>
          </Reveal>

          <Reveal className="card card-block" delay={60}>
            <div className="block-stamp">
              <LiveBlock />
              <div className="stamp-row mono">
                <span>
                  <i className="dot-sea" aria-hidden /> read
                </span>
                <span>
                  <i className="dot-mist" aria-hidden /> unknown
                </span>
                <span>
                  <i className="dot-ember" aria-hidden /> reverted
                </span>
              </div>
            </div>
            <div className="card-text">
              <h3>Three states, never a verdict</h3>
              <p>
                A check can prove something is there. It cannot prove something is absent. When a value cannot be read, the report says
                unknown, not clear.
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
