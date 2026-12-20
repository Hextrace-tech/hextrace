// Small line icons that label sections in place of "01 · …" numbers. Drawn on a 24 grid, 1.7 stroke, in the text
// colour, so they sit next to a mono label like one more character.
const PATHS = {
  trade: "M4 8h14l-3.5-3.5M20 16H6l3.5 3.5",
  pool: "M3 9.5c3 0 3-2 6-2s3 2 6 2 3-2 6-2M3 14c3 0 3-2 6-2s3 2 6 2 3-2 6-2M3 18.5c3 0 3-2 6-2s3 2 6 2 3-2 6-2",
  buyers: "M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15ZM12 13.5V10M9.5 3h5",
  hook: "M9 3.5v10a5 5 0 0 0 10 0V11l-3 2.5M9 3.5 6.5 6",
  token: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z",
  funding: "M5.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18.5 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7 16.5 11 12.5h3.5l3-3",
  history: "M4 12a8 8 0 1 0 2.4-5.7M4 4v3.5h3.5M12 8v4.5l3 2",
  price: "M4 20h16M5 15.5l4-4 3 3 6.5-6.5M15 8h3.5v3.5",
  bids: "M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01",
  rules: "M10 7h10M10 12h10M10 17h10M3.5 7l1.3 1.3L7.3 5.8M3.5 12l1.3 1.3 2.5-2.5M3.5 17l1.3 1.3 2.5-2.5",
  flag: "M5.5 21V3.5M5.5 4.5h12l-2.5 4 2.5 4h-12",
  hexagon: "M12 3 19.8 7.5v9L12 21l-7.8-4.5v-9Z",
  timer: "M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15ZM12 13.5l3-2.5M10 3h4M18.5 6.5l1.5-1.5",
  target: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 12h.01",
  play: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM10 8.8v6.4l5.3-3.2Z",
  coins: "M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3ZM4 7v5c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5",
  eye: "M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  loop: "M4.5 12a7.5 7.5 0 0 1 13-5.1M19.5 12a7.5 7.5 0 0 1-13 5.1M18 3.5v4h-4M6 20.5v-4h4",
  pin: "M12 21s6.5-6.2 6.5-11.2a6.5 6.5 0 0 0-13 0C5.5 14.8 12 21 12 21ZM12 12a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z",
  send: "M5 19 19 5M9 5h10v10",
  share: "M17.5 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6.5 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM17.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8.7 10.8l6.6-3.4M8.7 13.2l6.6 3.4",
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({ name, size = 15, className = "" }: { name: GlyphName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`glyph ${className}`} aria-hidden>
      <path d={PATHS[name]} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A section label: icon + words (the words may be empty). Replaces "01 · Test trade" style kickers. */
export function Kicker({ icon, label, className = "" }: { icon: GlyphName; label?: string; className?: string }) {
  return (
    <span className={`kicker ${className}`}>
      <Glyph name={icon} />
      {label ? <span>{label}</span> : null}
    </span>
  );
}
