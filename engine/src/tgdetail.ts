// The sections of a launch report as Telegram messages: the same facts as the report page, without its design.
// Each one has buttons to the other sections and back to the card.
import type { FundingTrail } from "./funding.ts";
import type { HookFlags } from "./hooks.ts";
import type { FirstBuyers } from "./market.ts";
import type { PoolState } from "./pool.ts";
import type { RoundTrip, RoundTripRevert } from "./simulate.ts";
import type { LaunchRow, ReportRow } from "./store.ts";
import { type Button, type Msg, esc, isPublicUrl } from "./tgcard.ts";
import type { Fact, Report } from "./types.ts";

export const SECTIONS = [
  { key: "t", label: "🧪 Trades" },
  { key: "p", label: "🌊 Pool" },
  { key: "b", label: "👥 Buyers" },
  { key: "k", label: "🪝 Hook" },
  { key: "o", label: "🪙 Token" },
  { key: "f", label: "💸 Funding" },
  { key: "h", label: "🕘 History" },
] as const;
export type SectionKey = (typeof SECTIONS)[number]["key"];

/** The buttons under a card or a section: the seven sections in two rows. */
export function sectionButtons(id: string, except?: SectionKey): Button[][] {
  const b = SECTIONS.filter((s) => s.key !== except).map((s) => ({ text: s.label, callback_data: `v:${s.key}:${id}` }));
  return [b.slice(0, 4), b.slice(4)];
}

const num = (n: number | bigint) => Number(n).toLocaleString("en-US");
const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const read = <T>(f?: Fact) => (f?.state === "read" ? (f.value as T) : undefined);
const why = (f?: Fact) => (f?.note ? ` <i>(${esc(f.note.slice(0, 80))})</i>` : "");

function eth(wei: string | bigint) {
  const v = BigInt(wei);
  const whole = v / 10n ** 18n;
  const frac = (v % 10n ** 18n).toString().padStart(18, "0").slice(0, 5).replace(/0+$/, "");
  return `${num(whole)}${frac ? `.${frac}` : ""} ETH`;
}

function tokens(raw: string | bigint, dec: number) {
  const v = BigInt(raw);
  if (!dec) return num(v);
  const base = 10n ** BigInt(dec);
  const frac = (v % base).toString().padStart(dec, "0").slice(0, 2).replace(/0+$/, "");
  return `${num(v / base)}${frac ? `.${frac}` : ""}`;
}

function table(rows: [string, string][]) {
  const w = Math.max(...rows.map(([k]) => k.length)) + 2;
  return `<pre>${rows.map(([k, v]) => esc(k.padEnd(w) + v)).join("\n")}</pre>`;
}

// Hook permission names in plain words (v4-core Hooks.sol).
const FLAG_WORDS: Record<string, string> = {
  beforeInitialize: "runs when the pool is created",
  afterInitialize: "runs right after the pool is created",
  beforeAddLiquidity: "runs before liquidity is added",
  afterAddLiquidity: "runs after liquidity is added",
  beforeRemoveLiquidity: "runs before liquidity is removed",
  afterRemoveLiquidity: "runs after liquidity is removed",
  beforeSwap: "runs before every trade",
  afterSwap: "runs after every trade",
  beforeDonate: "runs before a donation to LPs",
  afterDonate: "runs after a donation to LPs",
  beforeSwapReturnDelta: "can change a trade's amounts before it runs",
  afterSwapReturnDelta: "can change what a trader receives",
  afterAddLiquidityReturnDelta: "can change what a provider pays in",
  afterRemoveLiquidityReturnDelta: "can change what a provider takes out",
};

function trades(f: Report["facts"]): string[] {
  const runs: [string, string][] = [
    ["Next block", "sell.n+0"],
    ["5 blocks later", "sell.n+5"],
    ["10 blocks later", "sell.n+10"],
    ["20 blocks later", "sell.n+20"],
  ];
  const rows: [string, string][] = runs.map(([when, k]) => {
    const x = f[k];
    if (x?.state === "read") {
      const v = x.value as RoundTrip;
      return [when, `sold back, -${pct(v.lossBps)}`];
    }
    if (x?.state === "revert") return [when, `${(x.value as RoundTripRevert).step} reverts`];
    return [when, x ? "not tested" : "not run yet"];
  });
  const first = read<RoundTrip>(f["sell.n+0"]);
  const L = ["A test wallet buys 0.05 ETH of the token, approves it and sells it all back through Uniswap's router, in one simulation. No real funds.", "", table(rows)];
  if (first) {
    L.push(
      "",
      `Bought <b>${tokens(first.tokensReceived, 18)}</b> tokens, got back <b>${eth(first.ethBack)}</b> of ${eth(first.ethIn)}.`,
      first.otherRecipients.length
        ? `⚠️ During the trade, ${first.otherRecipients.length} other address${first.otherRecipients.length > 1 ? "es" : ""} received ETH or tokens: ${first.otherRecipients
            .slice(0, 3)
            .map((r) => `<code>${short(r.address)}</code>`)
            .join(", ")}.`
        : "Only the trader, the router and the pool moved ETH or tokens.",
    );
  }
  const rev = f["sell.n+0"]?.state === "revert" ? (f["sell.n+0"].value as RoundTripRevert) : undefined;
  if (rev) L.push("", `⛔ The ${esc(rev.step)} step reverted: <i>${esc(rev.reason.slice(0, 120))}</i>`);
  if (!f["sell.n+0"] || f["sell.n+0"].state === "unknown") L.push("", `⚪ Not tested${why(f["sell.n+0"])}`);
  return L;
}

function pool(f: Report["facts"], row: LaunchRow): string[] {
  const p = read<PoolState & { activeLiquidity: string; quoteReserve?: string }>(f["pool.state"]);
  if (!p) return [`⚪ The pool could not be read${why(f["pool.state"])}.`];
  const fee = read<{ kind: string; percent?: number }>(f["pool.fee"]);
  const rows: [string, string][] = [
    ["At current price", String(p.activeLiquidity) === "0" ? "no liquidity" : "liquidity in range"],
    ...(p.quoteReserve !== undefined ? ([["ETH in the pool", eth(p.quoteReserve)]] as [string, string][]) : []),
    ...(p.lpFeeNow !== undefined ? ([["LP fee now", `${(p.lpFeeNow / 10_000).toFixed(2)}%`]] as [string, string][]) : []),
    ...(fee ? ([["Fee setting", fee.kind === "dynamic" ? "dynamic (the hook sets it)" : `${fee.percent ?? "?"}%`]] as [string, string][]) : []),
    ...(p.tick !== undefined ? ([["Tick", num(p.tick)]] as [string, string][]) : []),
  ];
  return [
    "What the pool can fill at this block. Concentrated liquidity sits in price ranges; only the range around the current price fills a trade now.",
    "",
    table(rows),
    ...(row.pool_id ? [`Pool ID <code>${row.pool_id}</code>`] : row.pool ? [`Pool <code>${row.pool}</code>`] : []),
  ];
}

function buyers(f: Report["facts"]): string[] {
  const b = read<FirstBuyers & { blocks: [string, string] }>(f["buyers.first3"]);
  if (!b) return [`⚪ Not read${why(f["buyers.first3"])}.`];
  const L = [
    `Wallets that bought in the launch block and the two after it: <b>${pct(b.totalShareBps)}</b> of the supply, by <b>${num(b.wallets.length)}</b> wallet${b.wallets.length === 1 ? "" : "s"}.`,
    "A buy is credited to the wallet that signed the transaction, never to a router.",
  ];
  if (b.wallets.length) {
    L.push("");
    b.wallets
      .slice()
      .sort((x, y) => y.shareBps - x.shareBps)
      .slice(0, 10)
      .forEach((w, i) => L.push(`${i + 1}. <code>${short(w.wallet)}</code> · ${pct(w.shareBps)} · ${w.txs} tx${w.txs === 1 ? "" : "s"}`));
    if (b.wallets.length > 10) L.push(`+ ${num(b.wallets.length - 10)} more`);
  }
  if (!b.complete) L.push("", "<i>Not every block could be read; the list may be incomplete.</i>");
  return L;
}

function hook(f: Report["facts"], row: LaunchRow): string[] {
  if (row.protocol !== "uniswap-v4") return ["Uniswap v2, v3 and CCA have no hooks. Only v4 pools can attach a hook contract."];
  const addr = read<string>(f["hook.address"]);
  if (!addr || /^0x0{40}$/i.test(addr)) return ["✅ <b>No hook.</b> A plain Uniswap v4 pool: no extra code runs around trades or liquidity."];
  const flags = read<HookFlags>(f["hook.flags"]);
  const L = [`Hook <code>${addr}</code>`, ""];
  if (flags) {
    L.push(`<b>${flags.set.length} of 14</b> permissions set${flags.returnsDelta.length ? `, <b>${flags.returnsDelta.length}</b> can change amounts` : ""}:`);
    for (const name of flags.set) L.push(`${flags.returnsDelta.includes(name) ? "🟡" : "•"} ${FLAG_WORDS[name] ?? esc(name)}`);
  } else L.push(`⚪ Permissions not read${why(f["hook.flags"])}.`);
  const proxy = read<{ implementation?: string }>(f["hook.proxy"]);
  if (proxy?.implementation) L.push("", `🧩 Proxy: the hook's code lives at <code>${short(proxy.implementation)}</code> and can be replaced.`);
  return L;
}

function token(f: Report["facts"], row: LaunchRow): string[] {
  const dec = read<number>(f["token.decimals"]) ?? 18;
  const supply = read<string>(f["token.totalSupply"]);
  const owner = read<string>(f["token.owner"]);
  const code = read<{ size: number; opcodes: string[]; selectors: string[] }>(f["token.code"]);
  const proxy = read<{ implementation?: string }>(f["token.proxy"]);
  const rows: [string, string][] = [
    ["Name", String(read<string>(f["token.name"]) ?? "unknown")],
    ["Symbol", String(read<string>(f["token.symbol"]) ?? "unknown")],
    ["Decimals", String(dec)],
    ["Total supply", supply ? tokens(supply, Number(dec)) : "unknown"],
    ["owner()", owner ? (/^0x0{40}$/i.test(owner) ? "zero address" : short(owner)) : "none or not read"],
    ...(code ? ([["Code size", `${num(code.size)} bytes`]] as [string, string][]) : []),
  ];
  const L = [...(row.token ? [`CA <code>${row.token}</code>`, ""] : []), table(rows)];
  if (proxy?.implementation) L.push(`🧩 Proxy: the code lives at <code>${short(proxy.implementation)}</code> and can be replaced.`);
  if (code?.selectors.length) L.push(`Functions found in the code: ${code.selectors.slice(0, 8).map((s) => `<code>${esc(s)}</code>`).join(", ")}`);
  if (code?.opcodes.length) L.push(`Opcodes found: ${code.opcodes.map((s) => `<code>${esc(s)}</code>`).join(", ")}`);
  return L;
}

function funding(f: Report["facts"]): string[] {
  const t = read<FundingTrail>(f["funding.trail"]);
  if (!t) return [`⚪ Not traced${why(f["funding.trail"])}.`];
  const L = [`Where the creator's first ETH came from, followed back one wallet at a time.`, "", `🧑 Creator <code>${short(t.creator)}</code>`];
  for (const h of t.hops) {
    if (!h.fundedBy) {
      L.push("↳ no incoming ETH found");
      continue;
    }
    L.push(`↳ ${h.value ? `${eth(h.value)} ` : ""}from ${h.label ? `<b>${esc(h.label)}</b>` : `<code>${short(h.fundedBy)}</code>`}`);
  }
  L.push(
    "",
    t.stoppedAt
      ? `Stopped at a named ${t.hops.find((h) => h.label)?.kind ?? "source"}: <b>${esc(t.stoppedAt)}</b>.`
      : t.reason === "max-hops"
        ? "No named exchange, bridge or mixer within the hops followed."
        : t.reason === "contract"
          ? "Stopped at a contract."
          : "Stopped: no earlier funding found.",
  );
  return L;
}

function history(reports: ReportRow[]): string[] {
  if (!reports.length) return ["No report yet."];
  return [
    "Every reading of this launch, newest first. Each one is pinned to its block.",
    "",
    ...reports.slice(0, 10).map((r) => `📌 Block ${num(r.pin_block)} · ${r.read} read · ${r.unknown} unknown${r.revert ? ` · ${r.revert} reverted` : ""}`),
    ...(reports.length > 10 ? [`+ ${num(reports.length - 10)} older`] : []),
  ];
}

/** One section of a launch's latest report. */
export function sectionView(key: SectionKey, row: LaunchRow, rep: ReportRow | undefined, reports: ReportRow[], web: string): Msg {
  const title = SECTIONS.find((s) => s.key === key)!.label;
  const sym = esc((row.symbol ?? "Unnamed").slice(0, 24));
  const r = rep ? (JSON.parse(rep.report_json) as Report) : undefined;
  const body = !r
    ? ["⏳ Reading this launch. The first report lands within a block or two."]
    : key === "t"
      ? trades(r.facts)
      : key === "p"
        ? pool(r.facts, row)
        : key === "b"
          ? buyers(r.facts)
          : key === "k"
            ? hook(r.facts, row)
            : key === "o"
              ? token(r.facts, row)
              : key === "f"
                ? funding(r.facts)
                : history(reports);
  const url = `${web}/launch/${row.id}`;
  return {
    text: [
      `${title} · <b>$${sym}</b>`,
      "",
      ...body,
      "",
      ...(rep ? [`📌 Block ${num(rep.pin_block)}`] : []),
      ...(isPublicUrl(web) ? [] : [`🌐 <a href="${esc(url)}">Open $${sym} on HEXTRACE</a>`]),
      "<i>Facts, not advice.</i>",
    ].join("\n"),
    keyboard: [
      ...sectionButtons(row.id, key),
      [{ text: "⬅️ Back to the card", callback_data: `c:${row.id}` }, ...(isPublicUrl(web) ? [{ text: `🌐 $${(row.symbol ?? "?").slice(0, 10)} on web`, url }] : [])],
    ],
  };
}
