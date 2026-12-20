import Link from "next/link";
import { Reveal, Words } from "./Motion";
import { Glyph } from "./Glyph";

// For founders: the proof card every report has. The picture is a real card, the newest launch whose test trade has
// run (/launch/latest/card.png), so the landing page never shows made-up numbers.
export function ProofCard() {
  return (
    <section className="proofcard section">
      <div className="wrap pc-grid">
        <Reveal className="pc-card-wrap">
          <Link href="/launches" className="pc-shot" aria-label="See every launch and its proof card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/launch/latest/card.png" alt="The proof card of the newest launch HEXTRACE has read" width={1200} height={630} loading="lazy" />
          </Link>
        </Reveal>

        <div className="pc-copy">
          <p className="eyebrow mono">
            <span aria-hidden>◆</span> For founders
          </p>
          <Words text={"A proof card,\nnot a *badge*."} />
          <Reveal as="p" className="sec-lede" delay={120}>
            A badge says someone approved you. A proof card shows what the chain recorded about your launch, with the block it was read
            at. Post it on X or pin it in Telegram; anyone can open the full report behind it.
          </Reveal>
          <Reveal as="ol" className="pc-steps" delay={200}>
            <li>
              <Glyph name="play" size={17} />
              <span>
                <b>Simulate</b> your launch before you sign: on HEXTRACE Launch, the exact transaction and a test trade run first.
              </span>
            </li>
            <li>
              <Glyph name="send" size={17} />
              <span>
                <b>Launch.</b> HEXTRACE reads it within a block or two, like every other launch on Ethereum.
              </span>
            </li>
            <li>
              <Glyph name="share" size={17} />
              <span>
                <b>Share</b> the card from its report. It follows each new reading, and each reading keeps its block.
              </span>
            </li>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
