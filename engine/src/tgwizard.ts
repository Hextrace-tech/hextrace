// Launch a token from Telegram, one question at a time. The bot never signs anything: at the end it sends a link to the
// create page on the website with the answers filled in, where the creator connects a wallet, sees the pre-sign check
// and signs. The rules match the website's form (web/src/lib/launch/plan.ts), which checks everything again.
import { type Button, type Msg, esc, isPublicUrl } from "./tgcard.ts";

export type Mode = "instant" | "sale";
type Field = "name" | "symbol" | "supply" | "description" | "website" | "x" | "start" | "duration" | "floor" | "target";
export type Wizard = { mode: Mode; step: number; data: Partial<Record<Field, string>> };

const STEPS: Record<Mode, Field[]> = {
  instant: ["name", "symbol", "description", "website", "x"],
  sale: ["name", "symbol", "supply", "description", "website", "x", "start", "duration", "floor", "target"],
};
const OPTIONAL = new Set<Field>(["description", "website", "x", "supply", "floor"]);
const DEFAULTS: Partial<Record<Field, string>> = { supply: "1000000000", floor: "0.000000001" };
const STARTS = [
  [10, "10 min"],
  [60, "1 hour"],
  [360, "6 hours"],
  [1440, "1 day"],
] as const;
const DURATIONS = [
  [30, "30 min"],
  [60, "1 hour"],
  [360, "6 hours"],
  [1440, "1 day"],
  [4320, "3 days"],
] as const;

const QUESTIONS: Record<Field, string> = {
  name: "What is the token's <b>name</b>? (up to 40 characters, e.g. Basalt)",
  symbol: "Its <b>symbol</b>? (1–11 letters or digits, e.g. BSLT)",
  supply: "<b>Total supply</b> in whole tokens? Half is sold in the sale, half goes into the pool. Default 1,000,000,000.",
  description: "A short <b>description</b>? (up to 280 characters)",
  website: "Its <b>website</b>? (https only)",
  x: "Its <b>X profile</b>? (@handle or link)",
  start: "When should the <b>sale open</b>?",
  duration: "How long should it <b>run</b>?",
  floor: "<b>Starting price</b> in ETH per token? It is the lowest price anyone can pay. Default 0.000000001.",
  target: "<b>Target</b> in ETH? Miss it and every bidder takes back 100% of their ETH and no pool is made. (e.g. 0.5)",
};

export const startWizard = (mode: Mode): Wizard => ({ mode, step: 0, data: {} });
const field = (w: Wizard) => STEPS[w.mode][w.step];
export const done = (w: Wizard) => w.step >= STEPS[w.mode].length;

/** Checks one typed answer. Returns the cleaned value, or an error to show. */
export function check(f: Field, raw: string): { value?: string; error?: string } {
  const v = raw.trim();
  switch (f) {
    case "name":
      return v && v.length <= 40 ? { value: v } : { error: "Use 1 to 40 characters." };
    case "symbol":
      return /^[A-Za-z0-9]{1,11}$/.test(v) ? { value: v.toUpperCase() } : { error: "Use 1 to 11 letters or digits, no spaces." };
    case "supply": {
      const n = v.replace(/[,_\s]/g, "");
      return /^\d{1,30}$/.test(n) && BigInt(n) >= 2n ? { value: n } : { error: "Use a whole number, like 1000000000." };
    }
    case "description":
      return v.length <= 280 ? { value: v } : { error: "Keep it under 280 characters." };
    case "website":
      return /^https:\/\/[^\s<>"]+\.[^\s<>"]+$/.test(v) ? { value: v } : { error: "Send a full https:// link, or skip." };
    case "x": {
      const h = v.replace(/^@/, "").replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, "").split(/[/?#]/)[0];
      return /^[A-Za-z0-9_]{1,15}$/.test(h) ? { value: h } : { error: "Send an @handle or an x.com link, or skip." };
    }
    case "floor":
    case "target": {
      const n = v.replace(",", ".");
      return /^\d*\.?\d+$/.test(n) && Number(n) > 0 ? { value: n } : { error: "Send a number of ETH, like 0.5." };
    }
    default:
      return { error: "Pick one of the buttons." };
  }
}

/** Applies a typed answer and moves on; an error keeps the step. */
export function answer(w: Wizard, raw: string): { w: Wizard; error?: string } {
  const f = field(w);
  if (/^\/?skip$/i.test(raw.trim())) {
    if (!OPTIONAL.has(f)) return { w, error: "This one is needed." };
    return { w: { ...w, step: w.step + 1, data: DEFAULTS[f] ? { ...w.data, [f]: DEFAULTS[f] } : w.data } };
  }
  if (f === "start" || f === "duration") return { w, error: "Pick one of the buttons." };
  const r = check(f, raw);
  if (r.error) return { w, error: r.error };
  return { w: { ...w, step: w.step + 1, data: { ...w.data, [f]: r.value } } };
}

/** A tapped choice (sale open time or length, in minutes). */
export function choose(w: Wizard, f: "start" | "duration", minutes: string): Wizard {
  if (field(w) !== f) return w;
  return { ...w, step: w.step + 1, data: { ...w.data, [f]: minutes } };
}

const label = (mins: string | undefined, list: readonly (readonly [number, string])[]) => list.find(([m]) => String(m) === mins)?.[1] ?? "?";

/** The question for the current step, with the buttons it needs. */
export function prompt(w: Wizard): Msg {
  const f = field(w);
  const n = STEPS[w.mode].length;
  const head = `${w.mode === "instant" ? "⚡ Instant launch" : "⚖️ Fair launch"} · step ${w.step + 1} of ${n}`;
  const rows: Button[][] = [];
  if (f === "start") rows.push(STARTS.map(([m, l]) => ({ text: l, callback_data: `lw:t:${m}` })));
  if (f === "duration") rows.push(DURATIONS.slice(0, 3).map(([m, l]) => ({ text: l, callback_data: `lw:d:${m}` })), DURATIONS.slice(3).map(([m, l]) => ({ text: l, callback_data: `lw:d:${m}` })));
  if (OPTIONAL.has(f)) rows.push([{ text: DEFAULTS[f] ? "Use the default" : "Skip", callback_data: "lw:k" }]);
  rows.push([{ text: "❌ Cancel", callback_data: "lw:x" }]);
  return { text: [`<b>${head}</b>`, "", QUESTIONS[f]].join("\n"), keyboard: rows };
}

/** The finished answers as a link to the website's create page. */
export function launchUrl(w: Wizard, web: string): string {
  const d = w.data;
  const q = new URLSearchParams();
  const put = (k: string, v?: string) => v && q.set(k, v);
  put("name", d.name);
  put("symbol", d.symbol);
  put("desc", d.description);
  put("website", d.website);
  put("x", d.x);
  if (w.mode === "sale") {
    put("supply", d.supply);
    put("start", d.start);
    put("dur", d.duration);
    put("floor", d.floor);
    put("target", d.target);
  }
  return `${web}/launchpad/new/${w.mode}?${q.toString()}`;
}

/** The summary at the end, with the link to sign on the website. */
export function summary(w: Wizard, web: string): Msg {
  const d = w.data;
  const url = launchUrl(w, web);
  const pub = isPublicUrl(web);
  const L = [
    `✅ <b>Ready to launch</b> · ${w.mode === "instant" ? "⚡ Instant launch" : "⚖️ Fair launch"}`,
    "",
    `<b>${esc(d.name ?? "")}</b> · $${esc(d.symbol ?? "")}`,
    ...(d.description ? [`<i>${esc(d.description)}</i>`] : []),
    ...(d.website ? [`🌐 ${esc(d.website)}`] : []),
    ...(d.x ? [`𝕏 @${esc(d.x)}`] : []),
  ];
  if (w.mode === "instant") L.push("", "Supply 1,000,000,000 · all of it in a Uniswap v4 pool · trades from the launch block · you earn 0.25% of every swap");
  else
    L.push(
      "",
      `Supply ${Number(d.supply ?? DEFAULTS.supply).toLocaleString("en-US")} · half in the sale, half for the pool`,
      `Opens in ${label(d.start, STARTS)} · runs ${label(d.duration, DURATIONS)}`,
      `Starting price ${esc(d.floor ?? DEFAULTS.floor!)} ETH · target ${esc(d.target ?? "?")} ETH`,
      "You earn 0.3% of every swap once the pool is live",
    );
  L.push(
    "",
    "Next: open the launch page, add a picture if you like, connect your wallet, read the pre-sign check and sign. Nothing is sent until you sign.",
    ...(pub ? [] : ["", `👉 <a href="${esc(url)}">Open the launch page</a>`]),
    "",
    "<i>The bot never holds keys; your wallet signs on the website.</i>",
  );
  return {
    text: L.join("\n"),
    keyboard: [
      ...(pub ? [[{ text: "🚀 Open the launch page", url }]] : []),
      [
        { text: "✏️ Start over", callback_data: `lw:${w.mode === "instant" ? "i" : "s"}` },
        { text: "❌ Cancel", callback_data: "lw:x" },
      ],
    ],
  };
}
