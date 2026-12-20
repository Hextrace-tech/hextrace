// Emblems for the two ways to launch, cut from the same hexagon as the HEXTRACE mark.
// Instant: a bolt through the hexagon (trading from the first block).
// Fair launch: three rising steps on a base line (one price per block, rising as the sale fills).

function Frame({ size, children, label }: { size: number; children: React.ReactNode; label: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" role="img" aria-label={label} className="lmark">
      <path d="M32 3.5 56.7 17.75v28.5L32 60.5 7.3 46.25v-28.5L32 3.5Z" fill="var(--panel-2)" stroke="var(--line-2)" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M32 10.5 50.6 21.25v21.5L32 53.5 13.4 42.75v-21.5L32 10.5Z" stroke="var(--paper)" strokeOpacity="0.85" strokeWidth="2.2" strokeLinejoin="round" />
      {children}
    </svg>
  );
}

export function InstantMark({ size = 56 }: { size?: number }) {
  return (
    <Frame size={size} label="Instant launch">
      <path className="lmark-draw" d="M35.5 17 24.5 33.5h8.5l-4 13.5 11.5-17.5h-8.6L35.5 17Z" fill="var(--gold)" stroke="var(--gold)" strokeWidth="1.4" strokeLinejoin="round" pathLength={1} />
    </Frame>
  );
}

export function SaleMark({ size = 56 }: { size?: number }) {
  return (
    <Frame size={size} label="Fair launch">
      <path d="M21 43.5h22" stroke="var(--paper)" strokeOpacity="0.5" strokeWidth="2" strokeLinecap="round" />
      <rect className="lmark-rise" x="21.5" y="35" width="5.5" height="6" rx="1.2" fill="var(--gold)" fillOpacity="0.55" />
      <rect className="lmark-rise" x="29.25" y="29" width="5.5" height="12" rx="1.2" fill="var(--gold)" fillOpacity="0.78" style={{ transitionDelay: "380ms" }} />
      <rect className="lmark-rise" x="37" y="21.5" width="5.5" height="19.5" rx="1.2" fill="var(--gold)" style={{ transitionDelay: "500ms" }} />
    </Frame>
  );
}
