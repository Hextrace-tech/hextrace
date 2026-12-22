"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import wilderness from "../../public/art/wilderness-gifford-1866.jpg";
import type { LaunchRow } from "@/lib/engine";
import { type Examples, useExamples } from "@/lib/examples";
import { BOT_USERNAME } from "./Brand";
import { Words } from "./Motion";
import { InspectBox } from "./InspectBox";

type Mode = "traders" | "founders";

const COPY: Record<Mode, { title: string; sub: string; placeholder: string }> = {
  traders: {
    title: "See what a launch does,\n*before* you buy.",
    sub: "HEXTRACE reads every new Uniswap pool and CCA auction on Ethereum, simulates the sell, and pins each fact to a block you can re-check.",
    placeholder: "Paste a token, pool ID or transaction hash",
  },
  founders: {
    title: "Launch with proof,\n*not* promises.",
    sub: "Launch on Uniswap's own contracts, instantly or through a fair sale. The liquidity locks for good, the swap fees go to you, and buyers read the same neutral report from block one.",
    placeholder: "Paste your token address or launch transaction",
  },
};

type Chip = { label: string; href: string; external?: boolean; soon?: boolean };

/** The chips under the box open real reports from the local engine; without it they open the docs. */
function chipsFor(mode: Mode, ex: Examples | null): Chip[] {
  const report = (r: LaunchRow | undefined, section: string, fallback: string) => (r ? `/launch/${r.id}#${section}` : fallback);
  if (mode === "traders")
    return [
      { label: "Sell path after 20 blocks", href: report(ex?.sell, "sell", "/docs#round-trip") },
      { label: "Hook flags of a v4 pool", href: report(ex?.hook, "hook", "/docs#hook") },
      { label: "Who bought in block one", href: report(ex?.buyers, "buyers", "/docs#first-blocks") },
    ];
  return [
    { label: "Launch a token", href: "/launchpad" },
    { label: "Instant or fair launch?", href: "/#launch" },
    { label: "Watch your launch on Telegram", href: `https://t.me/${BOT_USERNAME}`, external: true },
  ];
}

export function Hero() {
  const [mode, setMode] = useState<Mode>("traders");
  const c = COPY[mode];
  const ex = useExamples();
  const chips = chipsFor(mode, ex);

  return (
    <section className="hero" id="top">
      <div className="hero-art" aria-hidden>
        <Image src={wilderness} alt="" fill preload sizes="100vw" placeholder="blur" className="hero-img" />
        <div className="hero-veil" />
      </div>

      <div className="hero-inner">
        <div className="mode" role="tablist" aria-label="Who is reading">
          {(["traders", "founders"] as Mode[]).map((m) => (
            <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? "is-on" : ""} onClick={() => setMode(m)}>
              {m === "traders" ? <IconEye /> : <IconSeal />}
              {m === "traders" ? "Traders" : "Founders"}
            </button>
          ))}
          <span className="mode-thumb" data-pos={mode} aria-hidden />
        </div>

        <div className="hero-copy" key={mode}>
          <Words as="h1" text={c.title} className="hero-title" />
          <p className="hero-sub fade-up" style={{ "--d": "260ms" } as React.CSSProperties}>
            {c.sub}
          </p>
          <div className="fade-up" style={{ "--d": "380ms" } as React.CSSProperties}>
            <InspectBox placeholder={c.placeholder} />
          </div>
          <ul className="chips fade-up" style={{ "--d": "480ms" } as React.CSSProperties}>
            {chips.map((chip) => (
              <li key={chip.label}>
                {chip.external ? (
                  <a className="chip" href={chip.href} target="_blank" rel="noreferrer">
                    {chip.label}
                    <ArrowOut />
                  </a>
                ) : (
                  <Link className="chip" href={chip.href}>
                    {chip.label}
                    {chip.soon ? <em className="chip-soon">soon</em> : <ArrowOut />}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <p className="art-credit">
        Sanford Robinson Gifford, <em>A Home in the Wilderness</em>, 1866 · Cleveland Museum of Art, CC0
      </p>
    </section>
  );
}

function ArrowOut() {
  return (
    <svg className="chip-arrow" width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M4 12 12 4M6 4h6v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconEye() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="8" cy="8" r="2" fill="currentColor" />
    </svg>
  );
}

function IconSeal() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M8 1.5 13.5 4v4.2c0 3-2.4 5.3-5.5 6.3-3.1-1-5.5-3.3-5.5-6.3V4L8 1.5Z" stroke="currentColor" strokeWidth="1.4" />
      <path d="m5.5 8 1.7 1.7L10.6 6.3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
