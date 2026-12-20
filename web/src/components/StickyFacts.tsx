"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import labrador from "../../public/art/labrador-bradford-1860.jpg";
import { FIRST_BUYERS, FUNDING, HOOK_FLAGS, PROMISES, SELL_RUNS } from "@/lib/sample";
import { Reveal, Words } from "./Motion";
import { Glyph, Kicker, type GlyphName } from "./Glyph";

// The kicker above each reading: what kind of fact it is, not its position in the list.
const TOPIC: Record<string, { icon: GlyphName; label: string }> = {
  hook: { icon: "hook", label: "Hook" },
  sell: { icon: "trade", label: "Test trade" },
  pool: { icon: "pool", label: "Pool" },
  buyers: { icon: "buyers", label: "First buyers" },
  funding: { icon: "funding", label: "Funding" },
  promises: { icon: "pin", label: "Declarations" },
};

const STEPS = [
  {
    key: "hook",
    nav: "Hook",
    title: "Fourteen flags, one fee field.",
    body: "A v4 hook declares its callbacks in the last bits of its address. We read all fourteen, the proxy slots behind it, and the pool's fee field, because a dynamic fee can tax a swap without any delta flag.",
  },
  {
    key: "sell",
    nav: "Sell test",
    title: "A round trip, block by block.",
    body: "Buy, approve and sell run as one simulation with no signature and no funds, then again 5, 10 and 20 blocks later. If a sell reverts, the report shows the block and the revert reason.",
  },
  {
    key: "pool",
    nav: "Pool",
    title: "What the pool can fill, right now.",
    body: "Active liquidity at the current price, the ETH sitting in the pool, and the LP fee in force this block. When nothing sits at the current price, a test buy can come back empty, and the report shows that instead of guessing why.",
  },
  {
    key: "buyers",
    nav: "First buyers",
    title: "Who was there in block one.",
    body: "We count the wallets that bought in the launch block and the two after it, and the share of supply they hold. Wallets come from transaction senders and Transfer events, never from router addresses.",
  },
  {
    key: "funding",
    nav: "Funding",
    title: "Where the gas came from.",
    body: "We follow the deployer's first funding up to three hops and stop at exchanges, bridges and mixers we can name. An unnamed wallet stays unnamed; we do not guess.",
  },
  {
    key: "promises",
    nav: "Promises · soon",
    title: "What was declared, against what happened.",
    body: "Coming next: founders declare LP locks, vesting and first-block buys before launch, and each declaration is checked at the launch block and again later, in plain words.",
  },
] as const;

export function StickyFacts() {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const el = track.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0;
      setProgress(p);
      setActive(Math.min(STEPS.length - 1, Math.floor(p * STEPS.length)));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const total = el.offsetHeight - window.innerHeight;
    const y = top + ((i + 0.5) / STEPS.length) * total;
    if (window.__lenis) window.__lenis.scrollTo(y, { duration: 1.1 });
    else window.scrollTo({ top: y, behavior: "smooth" });
  };

  return (
    <section className="facts section" id="facts">
      <div className="wrap">
        <header className="sec-head">
          <Words text={"One launch.\n*Every* fact, in order."} />
          <Reveal as="p" className="sec-lede" delay={120}>
            Five readings run on every new pool. Each one stands on its own, so a missing value never hides the ones that were read.
          </Reveal>
        </header>
      </div>

      {/* Desktop: the stage stays pinned while the steps scroll past. */}
      <div className="facts-track" ref={track} style={{ "--steps": STEPS.length } as React.CSSProperties}>
        <div className="facts-sticky">
          <div className="wrap facts-grid">
            <nav className="facts-nav" aria-label="Readings">
              {STEPS.map((s, i) => (
                <button key={s.key} className={i === active ? "is-on" : ""} onClick={() => go(i)} aria-current={i === active}>
                  <Glyph name={TOPIC[s.key].icon} />
                  {s.nav}
                </button>
              ))}
              <span className="facts-progress" aria-hidden>
                <i style={{ transform: `scaleY(${progress})` }} />
              </span>
            </nav>

            <div className="facts-stage">
              <Image src={labrador} alt="" fill sizes="(min-width: 900px) 60vw, 100vw" placeholder="blur" className="stage-img" />
              <div className="stage-veil" aria-hidden />
              {STEPS.map((s, i) => (
                <div
                  key={s.key}
                  className={`panel ${i === active ? "is-on" : i < active ? "is-past" : ""}`}
                  aria-hidden={i !== active}
                >
                  <Panel k={s.key} />
                </div>
              ))}
              <p className="art-credit art-credit-in">
                William Bradford, <em>Labrador Coast</em>, c. 1860 · Cleveland Museum of Art, CC0
              </p>
            </div>

            <div className="facts-copy">
              {STEPS.map((s, i) => (
                <article key={s.key} className={`fact-copy ${i === active ? "is-on" : ""}`} aria-hidden={i !== active}>
                  <p className="mono c-gold">
                    <Kicker icon={TOPIC[s.key].icon} label={TOPIC[s.key].label} />
                  </p>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Phone and small tablet: the same five readings as a plain list. */}
      <div className="wrap facts-list">
        {STEPS.map((s, i) => (
          <Reveal key={s.key} className="facts-item">
            <p className="mono c-gold">
              <Kicker icon={TOPIC[s.key].icon} label={TOPIC[s.key].label} />
            </p>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
            <div className="facts-item-ui">
              <Panel k={s.key} />
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function Panel({ k }: { k: (typeof STEPS)[number]["key"] }) {
  if (k === "hook")
    return (
      <div className="pcard">
        <div className="pcard-head mono">
          <span>Hook 0x…1ac0</span>
          <span className="tag-sample">Sample</span>
        </div>
        <ul className="flag-list">
          {HOOK_FLAGS.map((f) => (
            <li key={f.bit} className={`${f.on ? "on" : ""} ${f.delta ? "delta" : ""}`}>
              <span className="mono flag-bit">{String(f.bit).padStart(2, "0")}</span>
              <span className="flag-name mono">{f.name}</span>
              <span className="flag-state mono">{f.on ? "set" : "—"}</span>
            </li>
          ))}
        </ul>
        <div className="pcard-row mono">
          <span>fee field</span>
          <span className="c-mist">0x800000 · dynamic · cap unknown</span>
        </div>
      </div>
    );

  if (k === "pool")
    return (
      <div className="pcard">
        <div className="pcard-head mono">
          <span>Pool state · this block</span>
          <span className="tag-sample">Sample</span>
        </div>
        <div className="pool-meter" aria-hidden>
          <i style={{ width: "64%" }} />
        </div>
        <ul className="pool-list mono">
          <li>
            <span>Active liquidity</span>
            <span className="c-sea">31,923,275,419,435,177</span>
          </li>
          <li>
            <span>LP fee in force now</span>
            <span>3.00%</span>
          </li>
          <li>
            <span>Fee field in the pool key</span>
            <span className="c-mist">dynamic · hook sets it</span>
          </li>
          <li>
            <span>Same pool, 4 minutes later</span>
            <span className="c-ember">0 at the current price</span>
          </li>
        </ul>
      </div>
    );

  if (k === "sell")
    return (
      <div className="pcard">
        <div className="pcard-head mono">
          <span>Round trip · 0.05 ETH</span>
          <span className="tag-sample">Sample</span>
        </div>
        <div className="bars" aria-hidden>
          {SELL_RUNS.map((r) => (
            <div key={r.at} className="bar">
              <i style={{ height: `${r.loss * 26}%` }} />
              <span className="mono">{r.at}</span>
            </div>
          ))}
        </div>
        <table className="ptable mono">
          <tbody>
            {SELL_RUNS.map((r) => (
              <tr key={r.at}>
                <td>{r.block}</td>
                <td className="c-sea">sell ok</td>
                <td>{r.loss.toFixed(1)}% loss</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  if (k === "buyers") {
    const total = FIRST_BUYERS.reduce((a, b) => a + b.share, 0);
    return (
      <div className="pcard">
        <div className="pcard-head mono">
          <span>Blocks N to N+2</span>
          <span className="tag-sample">Sample</span>
        </div>
        <div className="supply" aria-hidden>
          {FIRST_BUYERS.map((b) => (
            <i key={b.wallet} className={b.linked ? "linked" : ""} style={{ width: `${b.share * 3}%` }} />
          ))}
        </div>
        <p className="pcard-big">
          <b>{total.toFixed(1)}%</b> <span>of supply bought in the first three blocks</span>
        </p>
        <ul className="buyer-list mono">
          {FIRST_BUYERS.map((b) => (
            <li key={b.wallet}>
              <span>{b.wallet}</span>
              <span className="c-faint">{b.block}</span>
              <span>{b.share.toFixed(1)}%</span>
              <span className={b.linked ? "c-gold" : "c-faint"}>{b.linked ? "same funder" : "—"}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (k === "funding")
    return (
      <div className="pcard">
        <div className="pcard-head mono">
          <span>Funding · up to 3 hops</span>
          <span className="tag-sample">Sample</span>
        </div>
        <ol className="chain">
          {FUNDING.map((f) => (
            <li key={f.hop}>
              <span className="chain-node mono">{f.hop === 0 ? "D" : f.hop}</span>
              <span className="chain-text">
                <b>{f.label}</b>
                <span className="mono c-faint">{f.address}</span>
              </span>
            </li>
          ))}
          <li className="chain-stop">
            <span className="chain-node mono">■</span>
            <span className="chain-text">
              <b>Stopped at a named bridge</b>
              <span className="mono c-faint">hop 3 not followed</span>
            </span>
          </li>
        </ol>
      </div>
    );

  return (
    <div className="pcard">
      <div className="pcard-head mono">
        <span>Declared vs observed</span>
        <span className="tag-sample">Sample</span>
      </div>
      <ul className="promise-list">
        {PROMISES.map((p) => (
          <li key={p.claim} className={`is-${p.state}`}>
            <span className="promise-claim">{p.claim}</span>
            <span className="promise-obs mono">{p.observed}</span>
            <span className="promise-state mono">{p.state === "read" ? "holds" : "unknown"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
