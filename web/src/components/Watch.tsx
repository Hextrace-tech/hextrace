"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import judith from "../../public/art/point-judith-heade-1867.jpg";
import { BOT_USERNAME, BrandIcon } from "./Brand";
import { LogoMark } from "./Logo";
import { Reveal, useInView, Words } from "./Motion";

const MESSAGES = [
  { from: "me", text: "/watch 0x7a3f…c91e" },
  { from: "bot", title: "Watching $TIDE", text: "Pool 0x3be1…a04c. I will write when a fact changes, not before." },
  { from: "bot", title: "Fee changed", text: "Dynamic fee read at 3.00%, now 9.40% at block 21,911,032.", tone: "gold" },
  { from: "bot", title: "Proxy slot changed", text: "Implementation 0x51c2…9a0e → 0x8d10…77f3 at block 21,912,447.", tone: "ember" },
  { from: "bot", title: "Liquidity fell to 0", text: "Active liquidity fell to 0 at block 21,913,006. Nothing is left at the current price.", tone: "ember" },
];

export function Watch() {
  const [ref, seen] = useInView<HTMLDivElement>("0px 0px -25% 0px");
  const [n, setN] = useState(0);

  useEffect(() => {
    if (!seen) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setN(MESSAGES.length);
      return;
    }
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setN(i);
      if (i >= MESSAGES.length) window.clearInterval(id);
    }, 700);
    return () => window.clearInterval(id);
  }, [seen]);

  return (
    <section className="watch section" id="watch">
      <div className="watch-frame">
        <Image src={judith} alt="" fill sizes="100vw" placeholder="blur" className="watch-img" />
        <div className="watch-veil" aria-hidden />

        <div className="wrap watch-grid">
          <div className="watch-copy">
            <p className="eyebrow mono">
              <span aria-hidden>◆</span> Telegram watch
            </p>
            <Words text={"The watch keeps going\n*after* launch day."} />
            <Reveal as="p" className="sec-lede" delay={120}>
              Send a launch to the HEXTRACE bot and it writes to you when a fact changes: liquidity drops, the LP fee moves, a proxy is
              upgraded, the owner or supply changes, or the simulated sell starts reverting.
            </Reveal>
            <Reveal as="ul" className="watch-list" delay={200}>
              <li>Only changes, never a price alert</li>
              <li>Every message names its block</li>
              <li>Stop any watch with one command</li>
            </Reveal>
            <Reveal className="watch-cta" delay={280}>
              <a className="btn btn-gold" href={`https://t.me/${BOT_USERNAME}`} target="_blank" rel="noreferrer">
                <BrandIcon name="telegram" size={18} className="on-gold" />
                Open @{BOT_USERNAME}
              </a>
              <p className="mono c-faint">
                or search <b>@{BOT_USERNAME}</b> in Telegram and send <b>/help</b>
              </p>
            </Reveal>
          </div>

          <div className="phone" ref={ref}>
            <div className="phone-top">
              <span className="phone-avatar">
                <LogoMark size={18} />
              </span>
              <span>
                <b>HEXTRACE</b>
                <small className="mono">@{BOT_USERNAME} · sample chat</small>
              </span>
            </div>
            <ul className="chat" aria-live="polite">
              {MESSAGES.slice(0, n).map((m, i) => (
                <li key={i} className={`msg ${m.from === "me" ? "msg-me" : "msg-bot"} ${m.tone ? `tone-${m.tone}` : ""}`}>
                  {m.title ? <b>{m.title}</b> : null}
                  <span className={m.from === "me" ? "mono" : ""}>{m.text}</span>
                </li>
              ))}
              {n < MESSAGES.length && seen ? (
                <li className="msg msg-bot typing" aria-hidden>
                  <i />
                  <i />
                  <i />
                </li>
              ) : null}
            </ul>
            <div className="phone-input mono">/watch &lt;token or pool&gt;</div>
          </div>
        </div>

        <p className="art-credit">
          Martin Johnson Heade, <em>Point Judith, Rhode Island</em>, 1867–68 · Cleveland Museum of Art, CC0
        </p>
      </div>
    </section>
  );
}
