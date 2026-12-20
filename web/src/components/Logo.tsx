import { useId } from "react";

// The HEXTRACE mark, "Block pulse": a flat reading line runs into a block, rises only where it meets it (60°, the
// hexagon's own angle) and stops at a pinned point. The line is cut out of the hexagon, so the mark is one shape.
// Masters and icons: apps/hextrace/docs/design/logo (the previous mark is kept there as Logo.old.tsx).
export const MARK_PATH =
  "M29.3 142H58.23L89.4 88H166.59L192.58 133.01A19 19 0 1 1 175.26 143.01L155.05 108H100.95L69.77 162H29.3V185L128 242L226.7 185V71L128 14L29.3 71Z";

/**
 * tone "gild": gold leaf on dark backgrounds (flat gold below 24 px, where a gradient only blurs);
 * "ink": one colour in the text colour, for light backgrounds.
 */
export function LogoMark({ size = 26, className = "", tone = "gild" }: { size?: number; className?: string; tone?: "gild" | "ink" }) {
  const id = useId().replace(/:/g, "");
  const gild = tone === "gild" && size >= 24;
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" className={className} aria-hidden>
      {gild ? (
        <defs>
          <linearGradient id={`g${id}`} x1="0.15" y1="0" x2="0.85" y2="1">
            <stop offset="0" stopColor="#fff1c4" />
            <stop offset=".22" stopColor="#f2c76d" />
            <stop offset=".5" stopColor="#d99a3a" />
            <stop offset=".72" stopColor="#f6d488" />
            <stop offset="1" stopColor="#9a6421" />
          </linearGradient>
        </defs>
      ) : null}
      <path d={MARK_PATH} fill={tone === "ink" ? "currentColor" : gild ? `url(#g${id})` : "var(--gold)"} />
      {gild && size >= 64 ? <path d={MARK_PATH} fill="none" stroke="#fff4cf" strokeOpacity=".5" strokeWidth="2" /> : null}
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`logo ${className}`}>
      <LogoMark />
      <span className="logo-word">HEXTRACE</span>
    </span>
  );
}
