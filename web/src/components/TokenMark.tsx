// A small mark that is unique to each token address: a hexagon cut into six triangles, coloured from the
// address bytes with the site palette. No initials, no fake logos; the same address always draws the same mark.

const TONES = ["#e9b75f", "#86c2b8", "#e4694c", "#b4add6", "#f3eee3", "#5f8f88", "#c98d3c", "#8a83b8"];

function bytesOf(address?: string | null): number[] {
  const hex = (address ?? "0x0").replace(/^0x/, "").padEnd(40, "0");
  const out: number[] = [];
  for (let i = 0; i < 40; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16) || 0);
  return out;
}

export function TokenMark({ address, size = 40 }: { address?: string | null; size?: number }) {
  const b = bytesOf(address);
  const r = 15;
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return [16 + r * Math.cos(a), 16 + r * Math.sin(a)] as const;
  });
  const base = TONES[b[0] % TONES.length];
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className="token-mark" aria-hidden>
      <polygon points={pts.map((p) => p.join(",")).join(" ")} fill={base} opacity={0.18} />
      {pts.map((p, i) => {
        const q = pts[(i + 1) % 6];
        const on = b[i + 1] % 3 !== 0;
        return on ? (
          <polygon key={i} points={`16,16 ${p[0]},${p[1]} ${q[0]},${q[1]}`} fill={TONES[b[i + 7] % TONES.length]} opacity={0.35 + (b[i + 13] % 5) * 0.13} />
        ) : null;
      })}
      <polygon points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={base} strokeWidth={1.2} opacity={0.9} />
    </svg>
  );
}
