"use client";

import { useState } from "react";
import { LogoMark } from "./Logo";
import { Reveal, Words } from "./Motion";

const QA = [
  {
    q: "Is HEXTRACE a launchpad?",
    a: "The reports only read the chain. HEXTRACE Launch is a separate page for launching on Uniswap's own contracts: it holds no funds, takes no fee, and its launches get exactly the same report as every other launch.",
  },
  {
    q: "Does a passing sell test mean a token is safe?",
    a: "No. It means the sell worked at that block, for that sender, at that size. A token can treat senders, blocks or amounts differently, so the report shows the block and lets you run it again.",
  },
  {
    q: "Why do some facts say unknown?",
    a: "A check can prove that something is there, not that it is absent. When a value could not be read, the report says unknown instead of clear.",
  },
  {
    q: "Which launches are covered?",
    a: "Ethereum mainnet: Uniswap v4 pools with or without hooks, Uniswap v2 and v3 pairs, and Uniswap CCA auctions. Launches are found from block logs, so private launches are included.",
  },
  {
    q: "Do I need to connect a wallet?",
    a: "Not to read reports: they are public pages, and alerts come through a Telegram bot. A wallet is only needed to launch a token or bid in a sale, and your wallet signs every transaction itself.",
  },
  {
    q: "Can I check a fact myself?",
    a: "Yes. Every report names its block and hash, and every fact names the RPC that answered, so the same call can be made again against any Ethereum node. A one-click re-run in your own browser is next on the list.",
  },
  {
    q: "How do Telegram alerts work?",
    a: "Send /watch with a launch transaction, a token or a pool ID to @HextraceWatchBot, or press Watch on any report. The launch is read again every few minutes, and the bot writes only when a fact changes: liquidity, LP fee, proxy, owner, supply, or the simulated sell.",
  },
  {
    q: "Is HEXTRACE running today?",
    a: "The engine runs and writes real reports for every new launch; the live list and each report use real data. The landing page examples marked Sample are illustrations. Public hosting comes next.",
  },
];

export function Faq() {
  const [open, setOpen] = useState(0);

  return (
    <section className="faq section" id="faq">
      <div className="wrap faq-grid">
        <div className="faq-head">
          <p className="eyebrow mono">
            <span aria-hidden>◆</span> FAQ
          </p>
          <Words text={"Questions,\n*answered plainly*."} />
        </div>

        <Reveal className="faq-chat" delay={100}>
          <ul className="faq-qs" aria-label="Questions">
            {QA.map((x, i) => (
              <li key={x.q}>
                <button className={`faq-q ${i === open ? "is-on" : ""}`} onClick={() => setOpen(i)} aria-expanded={i === open}>
                  {x.q}
                </button>
              </li>
            ))}
          </ul>
          <div className="faq-answer" aria-live="polite">
            <p className="faq-asked">{QA[open].q}</p>
            <div className="faq-bubble" key={open}>
              <span className="faq-avatar" aria-hidden>
                <LogoMark size={16} />
              </span>
              <p>{QA[open].a}</p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
