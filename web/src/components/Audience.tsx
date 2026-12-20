"use client";

import Link from "next/link";
import { useState } from "react";
import { SAMPLE } from "@/lib/sample";
import { Reveal, Words } from "./Motion";

const TABS = [
  {
    key: "traders",
    label: "Traders",
    title: "One page before you buy.",
    body: "Open any new launch and see the sell test, the hook, the first buyers and the funding trail on one page, each with its block.",
    cta: "See live launches",
    href: "/launches",
  },
  {
    key: "founders",
    label: "Founders",
    title: "Launch here, with the report from block one.",
    body: "Pick an instant launch or a fair sale on Uniswap's own contracts. The liquidity is locked for good, the swap fees go to you and HEXTRACE takes nothing. Your buyers read the same neutral report as for any other launch.",
    cta: "Launch a token",
    href: "/launchpad",
  },
  {
    key: "bots",
    label: "Bots & wallets",
    title: "Facts your code can read.",
    body: "The same facts as JSON, per launch and per block, with unknown kept apart from zero. A read-only API runs with the engine today; public pay-per-call access comes later.",
    cta: "Read the API notes",
    href: "/docs#api",
  },
  {
    key: "lps",
    label: "Liquidity providers",
    title: "Know the hook before you add liquidity.",
    body: "Which callbacks a hook can run when you add or remove liquidity, whether it can change amounts, and whether it sits behind a proxy.",
    cta: "Browse hooked pools",
    href: "/launches?filter=hook",
  },
] as const;

export function Audience() {
  const [tab, setTab] = useState(0);
  const t = TABS[tab];

  return (
    <section className="audience section" id="who">
      <div className="wrap">
        <header className="sec-head center">
          <Words text={"Built to *read*. Made to *share*."} />
        </header>

        <Reveal className="tabs" delay={80}>
          <div role="tablist" aria-label="Who it is for" className="tab-list">
            {TABS.map((x, i) => (
              <button key={x.key} role="tab" aria-selected={i === tab} className={i === tab ? "is-on" : ""} onClick={() => setTab(i)}>
                {x.label}
              </button>
            ))}
          </div>

          <div className="tab-panel" role="tabpanel" key={t.key}>
            <div className="tab-copy">
              <h3>{t.title}</h3>
              <p>{t.body}</p>
              <Link href={t.href} className="btn btn-gold">
                {t.cta}
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
                  <path d="M4 12 12 4M6 4h6v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            </div>
            <div className="tab-ui">
              <TabUI k={t.key} />
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function TabUI({ k }: { k: (typeof TABS)[number]["key"] }) {
  if (k === "traders")
    return (
      <div className="mini-report">
        <div className="mr-head">
          <b>{SAMPLE.token}</b>
          <span className="mono c-faint">block {SAMPLE.block.toLocaleString("en-US")}</span>
          <span className="tag-sample mono">Sample</span>
        </div>
        {[
          ["Sell path", "works · 2.2% loss", "sea"],
          ["After 20 blocks", "works · 2.4% loss", "sea"],
          ["Hook", "4 of 14 flags · no delta", "sea"],
          ["Dynamic fee cap", "unknown", "mist"],
          ["First three blocks", "18.4% of supply", "sea"],
        ].map(([a, b, c]) => (
          <div className="mr-row" key={a}>
            <span>{a}</span>
            <span className={`mono c-${c}`}>{b}</span>
          </div>
        ))}
      </div>
    );

  if (k === "founders")
    return (
      <div className="declare">
        <div className="mr-head">
          <b>Declaration</b>
          <span className="mono c-faint">before launch</span>
          <span className="tag-sample mono">Sample</span>
        </div>
        {[
          ["LP lock", "180 days"],
          ["Team buys in block one", "0"],
          ["Vesting", "12 months, linear"],
          ["Mint after launch", "none"],
        ].map(([a, b]) => (
          <label className="declare-row" key={a}>
            <span>{a}</span>
            <span className="declare-val mono">{b}</span>
          </label>
        ))}
        <div className="declare-foot mono">
          <span className="c-sea">Launch tx simulated · no revert</span>
          <span className="c-faint">gas 9.1M of 16.7M cap</span>
        </div>
      </div>
    );

  if (k === "bots")
    return (
      <pre className="code mono" aria-label="Example JSON response">
        <code>
          {`{
  "launch": "${SAMPLE.tokenAddress}",
  "block": ${SAMPLE.block},
  "facts": {
    "sell":        { "state": "read", "lossBps": 220 },
    "sellAt+20":   { "state": "read", "lossBps": 240 },
    "hookFlags":   { "state": "read", "bits": "0x12c0" },
    "dynamicFee":  { "state": "unknown" },
    "firstBlocks": { "state": "read", "supplyBps": 1840 }
  }
}`}
        </code>
      </pre>
    );

  return (
    <div className="mini-report">
      <div className="mr-head">
        <b>Hook 0x…1ac0</b>
        <span className="mono c-faint">liquidity callbacks</span>
        <span className="tag-sample mono">Sample</span>
      </div>
      {[
        ["beforeAddLiquidity", "not set", "faint"],
        ["beforeRemoveLiquidity", "set", "gold"],
        ["afterAddLiquidityReturnDelta", "not set", "faint"],
        ["afterRemoveLiquidityReturnDelta", "not set", "faint"],
        ["Proxy slots", "empty · unknown", "mist"],
      ].map(([a, b, c]) => (
        <div className="mr-row" key={a}>
          <span className="mono">{a}</span>
          <span className={`mono c-${c}`}>{b}</span>
        </div>
      ))}
    </div>
  );
}
