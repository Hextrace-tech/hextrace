import { Reveal, Words } from "./Motion";
import { Kicker, type GlyphName } from "./Glyph";

const ITEMS: { icon: GlyphName; verb: string; title: string; body: string; tools: string[] }[] = [
  {
    icon: "eye",
    verb: "Observe",
    title: "Every new pool, from the block itself.",
    body: "Launches are read from Initialize, PairCreated and PoolCreated logs as each block lands, so launches sent privately are covered as well as public ones.",
    tools: ["Block logs", "Uniswap v2 · v3 · v4", "CCA auctions"],
  },
  {
    icon: "loop",
    verb: "Simulate",
    title: "Run the trade before anyone takes it.",
    body: "eth_simulateV1 chains buy, approve and sell across blocks. No signature, no funds, no wallet. Each run names its block and the node that answered.",
    tools: ["eth_simulateV1", "State override", "Multi-block"],
  },
  {
    icon: "pin",
    verb: "Prove",
    title: "Facts pinned to a block, never a verdict.",
    body: "Each fact carries the block number and hash it was read at. What could not be read says unknown. No scores, no labels about people.",
    tools: ["Block hash", "Source per fact", "Unknown ≠ clear"],
  },
];

export function Principles() {
  return (
    <section className="principles section">
      <div className="wrap">
        <header className="sec-head center">
          <p className="eyebrow mono">
            <span aria-hidden>◆</span> What HEXTRACE does
          </p>
          <Words text={"Observe. Simulate. *Prove.*"} />
          <Reveal as="p" className="sec-lede" delay={120}>
            Three steps for every launch on Ethereum, the same way every time.
          </Reveal>
        </header>

        <div className="pr-grid">
          {ITEMS.map((it, i) => (
            <Reveal key={it.verb} className="pr-col" delay={i * 110}>
              <p className="pr-n mono">
                <Kicker icon={it.icon} label={it.verb.toUpperCase()} />
              </p>
              <h3>{it.title}</h3>
              <p className="pr-body">{it.body}</p>
              <ul className="pr-tools">
                {it.tools.map((t) => (
                  <li key={t} className="mono">
                    {t}
                  </li>
                ))}
              </ul>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
