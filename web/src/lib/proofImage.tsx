// The proof card as a 1200×630 PNG, for the download button and for link previews on X and Telegram.
// ImageResponse (Satori) lays out flexbox only, and uses the Geist font that ships with Next, so nothing is downloaded.
import { ImageResponse } from "next/og";
import { MARK_PATH } from "@/components/Logo";
import { units } from "./engine";
import type { Proof, ProofTone } from "./proof";

export const CARD = { width: 1200, height: 630 };

const INK = "#0b0c0d";
const PAPER = "#f3eee3";
const FAINT = "rgba(11, 12, 13, 0.52)";
const LINE = "rgba(11, 12, 13, 0.13)";
// The site's state colours, a shade deeper so they hold up on paper.
const TONE: Record<ProofTone, string> = { sea: "#4f9e90", gold: "#d39a3a", ember: "#d4553a", mist: "#958dc6", plain: "rgba(11, 12, 13, 0.3)" };

/** A token logo as a data: URI Satori can draw (PNG, JPEG or GIF), fetched with a short timeout. Anything else: none. */
async function logoData(url?: string): Promise<string | null> {
  if (!url) return null;
  if (/^data:image\/(png|jpe?g|gif);base64,/.test(url)) return url;
  if (!/^https:\/\//.test(url)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(png|jpe?g|gif)/.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 400_000 ? null : `data:${type.split(";")[0]};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

const short = (a: string, head = 6, tail = 4) => `${a.slice(0, head)}…${a.slice(-tail)}`;
/** Keeps a line to `n` characters, cutting at a word and adding an ellipsis, so every fact stays on one line. */
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…`);

export async function proofImage(p: Proof, headers: Record<string, string> = {}) {
  const logo = await logoData(p.logo);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "44px 60px 36px", background: PAPER, color: INK }}>
        {/* brand */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <svg width="40" height="40" viewBox="0 0 256 256">
              <path d={MARK_PATH} fill={INK} />
            </svg>
            <span style={{ fontSize: 26, letterSpacing: 4 }}>HEXTRACE</span>
          </div>
          <span style={{ fontSize: 22, color: FAINT, letterSpacing: 2 }}>LAUNCH FACTS · ETHEREUM</span>
        </div>

        {/* token */}
        <div style={{ display: "flex", alignItems: "center", gap: 26, marginTop: 28 }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} width={92} height={92} style={{ borderRadius: 46 }} alt="" />
          ) : (
            <div style={{ width: 92, height: 92, borderRadius: 46, background: INK, color: PAPER, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44 }}>
              {p.symbol.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "baseline" }}>
              <span style={{ fontSize: 78, lineHeight: 1, letterSpacing: -2 }}>{clip(p.symbol, 14)}</span>
              <span style={{ fontSize: 40, color: FAINT, marginLeft: 6 }}>/{p.quote}</span>
            </div>
            <span style={{ fontSize: 22, color: FAINT, marginTop: 10 }}>
              {[p.name && p.name !== p.symbol ? p.name.slice(0, 32) : null, p.protocol, `launched at block ${p.launchBlock.toLocaleString("en-US")}`, p.token ? short(p.token) : null]
                .filter(Boolean)
                .join("  ·  ")}
            </span>
          </div>
        </div>

        {/* six facts, three by two */}
        <div style={{ display: "flex", flexWrap: "wrap", marginTop: 28, borderTop: `1.5px solid ${LINE}`, borderBottom: `1.5px solid ${LINE}` }}>
          {p.rows.map((r, i) => (
            <div
              key={r.k}
              style={{
                width: "33.333%",
                display: "flex",
                flexDirection: "column",
                padding: "18px 22px 16px",
                paddingLeft: i % 3 === 0 ? 0 : 22,
                borderLeft: i % 3 === 0 ? "none" : `1.5px solid ${LINE}`,
                borderBottom: i < 3 ? `1.5px solid ${LINE}` : "none",
              }}
            >
              <span style={{ fontSize: 19, color: FAINT }}>{r.k}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8 }}>
                <div style={{ width: 14, height: 14, borderRadius: 7, background: TONE[r.tone] }} />
                <span style={{ fontSize: 34 }}>{clip(r.v, 18)}</span>
              </div>
              <span style={{ fontSize: 18, color: FAINT, marginTop: 6 }}>{clip(r.sub, 36)}</span>
            </div>
          ))}
        </div>

        {/* where and when it was read */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "auto", paddingTop: 16, fontSize: 20, color: FAINT }}>
          <span>
            Read at block {units(p.pin.block, 0)} · {p.pin.time}
          </span>
          <span>block hash {short(p.pin.hash, 10, 6)}</span>
        </div>
      </div>
    ),
    { ...CARD, headers },
  );
}
