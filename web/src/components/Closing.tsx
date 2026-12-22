import Image from "next/image";
import Link from "next/link";
import twilight from "../../public/art/twilight-church-1860.jpg";
import { BOT_USERNAME, CONTACT_EMAIL, GITHUB_URL } from "./Brand";
import { InspectBox } from "./InspectBox";
import { Logo, LogoMark } from "./Logo";
import { Reveal, Words } from "./Motion";

export function Cta() {
  return (
    <section className="cta" id="inspect">
      <div className="cta-frame">
        <Image src={twilight} alt="" fill sizes="100vw" placeholder="blur" className="cta-img" />
        <div className="cta-veil" aria-hidden />
        <div className="cta-inner">
          <Words text={"Inspect a launch.\n*Pinned* to the block."} />
          <Reveal as="p" className="sec-lede" delay={120}>
            Paste a token, a pool ID or a launch transaction. The report shows what was read, what was not, and where.
          </Reveal>
          <Reveal delay={220} className="cta-box">
            <InspectBox placeholder="Token, pool ID or transaction hash" id="inspect-input-2" />
          </Reveal>
        </div>
        <p className="art-credit">
          Frederic Edwin Church, <em>Twilight in the Wilderness</em>, 1860 · Cleveland Museum of Art, CC0
        </p>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-frame">
        <div className="footer-mark" aria-hidden>
          <span className="fm-grid" />
          <span className="fm-logo">
            <LogoMark size={120} tone="ink" />
            <span className="fm-word">HEXTRACE</span>
          </span>
        </div>

        <div className="footer-cols">
          <div>
            <p className="mono c-faint">Product</p>
            <Link href="/launches">Live launches</Link>
            <Link href="/#inspect">Inspect a launch</Link>
            <a href={`https://t.me/${BOT_USERNAME}`} target="_blank" rel="noreferrer">
              Telegram bot
            </a>
            <Link href="/#status">Status</Link>
          </div>
          <div>
            <p className="mono c-faint">Docs</p>
            <Link href="/docs">Overview</Link>
            <Link href="/docs#reading-a-report">Reading a report</Link>
            <Link href="/docs#telegram">Telegram watch</Link>
            <Link href="/docs#api">API</Link>
          </div>
          <div>
            <p className="mono c-faint">Reading</p>
            <Link href="/#faq">FAQ</Link>
            <a href="https://eips.ethereum.org/EIPS/eip-8470" target="_blank" rel="noreferrer">
              ERC-8470 draft
            </a>
            <a href="https://docs.uniswap.org/contracts/v4/concepts/hooks" target="_blank" rel="noreferrer">
              Uniswap v4 hooks
            </a>
          </div>
          <div>
            <p className="mono c-faint">Contact</p>
            <a href={`https://t.me/${BOT_USERNAME}`} target="_blank" rel="noreferrer">
              Telegram
            </a>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">
              GitHub
            </a>
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </div>
        </div>

        <div className="footer-base">
          <Logo />
          <p className="c-faint">
            Read-only facts for informational purposes. Not financial advice. Paintings by S. R. Gifford, W. Bradford, M. J. Heade and F. E.
            Church, from the Cleveland Museum of Art Open Access collection (CC0). Ethereum, Uniswap, Etherscan, Alchemy, Telegram and other logos belong to their owners and only mark the data sources and pairs HEXTRACE reads.
          </p>
          <p className="mono c-faint">In development · 2026</p>
        </div>
      </div>
    </footer>
  );
}
