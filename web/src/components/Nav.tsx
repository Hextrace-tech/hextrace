"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BOT_USERNAME, BrandIcon } from "./Brand";
import { Logo } from "./Logo";

// Two bars, one at a time:
// - "landing" on the home page: its links scroll to the home page's own sections.
// - "app" everywhere else (live board, reports, launch, docs): its links go to app pages only, so no link sends a
//   reader back to the landing page by surprise. The Telegram bot opens directly.
const LANDING = [
  { href: "/launches", label: "Live launches" },
  { href: "/launchpad", label: "Launch" },
  { href: "#facts", label: "How it works" },
  { href: "#watch", label: "Telegram" },
  { href: "/docs", label: "Docs" },
];
const APP = [
  { href: "/launches", label: "Live launches", match: ["/launches", "/launch/"] },
  { href: "/launchpad", label: "Launch", match: ["/launchpad"] },
  { href: "/docs", label: "Docs", match: ["/docs"] },
];

/**
 * `solid` starts the bar in its dark state (pages without a painted hero); `wide` matches the full-width data pages;
 * `end` replaces the right-hand button (the launch pages put the wallet there).
 */
export function Nav({ variant = "app", solid: always = false, wide = false, end }: { variant?: "landing" | "app"; solid?: boolean; wide?: boolean; end?: ReactNode }) {
  const path = usePathname();
  const [solid, setSolid] = useState(always);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (always) return;
    const onScroll = () => setSolid(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [always]);

  const close = () => setOpen(false);
  return (
    <header className={`nav nav-${variant} ${wide ? "nav-wide" : ""} ${solid ? "is-solid" : ""} ${open ? "is-open" : ""}`}>
      <div className="nav-inner">
        <Link href="/" className="nav-logo" aria-label="HEXTRACE home" onClick={close}>
          <Logo />
        </Link>
        <nav className="nav-links" aria-label={variant === "landing" ? "Sections" : "App"}>
          {variant === "landing"
            ? LANDING.map((l) => (
                <Link key={l.href} href={l.href} onClick={close}>
                  {l.label}
                </Link>
              ))
            : APP.map((l) => {
                const on = l.match.some((m) => (m.endsWith("/") ? path.startsWith(m) : path === m || path.startsWith(`${m}/`)));
                return (
                  <Link key={l.href} href={l.href} onClick={close} className={on ? "is-on" : ""} aria-current={on ? "page" : undefined}>
                    {l.label}
                  </Link>
                );
              })}
          {variant === "app" ? (
            <a className="nav-menu-extra" href={`https://t.me/${BOT_USERNAME}`} target="_blank" rel="noreferrer" onClick={close}>
              Telegram bot ↗
            </a>
          ) : (
            <Link href="/#inspect" className="nav-menu-cta" onClick={close}>
              Inspect a launch
            </Link>
          )}
        </nav>
        <div className="nav-end">
          {variant === "app" ? (
            <a className="nav-tg" href={`https://t.me/${BOT_USERNAME}`} target="_blank" rel="noreferrer" title={`Alerts on Telegram: @${BOT_USERNAME}`}>
              <BrandIcon name="telegram" size={15} />
              <span>Alerts</span>
            </a>
          ) : (
            <span className="nav-chain mono">
              <i aria-hidden /> Ethereum
            </span>
          )}
          {end ?? (
            <Link href={variant === "landing" ? "/launches" : "/launchpad"} className="btn btn-light btn-sm">
              {variant === "landing" ? "Open the app" : "Launch a token"}
            </Link>
          )}
          <button className="nav-burger" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <span />
            <span />
          </button>
        </div>
      </div>
    </header>
  );
}
