import { QUOTES } from "./addresses.ts";
import type { LaunchRow, ReportRow } from "./store.ts";
import type { SellBrief, Summary } from "./summary.ts";
import { sectionButtons } from "./tgdetail.ts";

// Telegram messages for the watch bot, as plain functions so they can be tested without Telegram.
// Telegram HTML allows only a few tags (b, i, code, a, ...); everything that comes from a token is escaped.
// Wording stays neutral: colours and icons follow the size of a number, never a judgement about people.

export type Button = { text: string; url?: string; callback_data?: string };
export type Msg = { text: string; keyboard?: Button[][] };

/** What Telegram counts against the 1,024-character caption limit: the text without tags, entities decoded. */
export const visibleLength = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot);/g, "x").length;

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const num = (n: number) => n.toLocaleString("en-US");
const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const plural = (n: number, one: string) => `${num(n)} ${n === 1 ? one : `${one}s`}`;

const PROTOCOL: Record<string, string> = {
  "uniswap-v2": "Uniswap v2",
  "uniswap-v3": "Uniswap v3",
  "uniswap-v4": "Uniswap v4",
  "uniswap-cca": "Uniswap CCA",
};

/** Telegram refuses buttons that point at localhost or a private address, so those links go in the text instead. */
export function isPublicUrl(u: string): boolean {
  try {
    const x = new URL(u);
    const h = x.hostname;
    if (x.protocol !== "https:") return false;
    return !(h === "localhost" || h.endsWith(".localhost") || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h));
  } catch {
    return false;
  }
}

export function ago(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** Wei as ETH with up to 4 decimals, for display only. */
function ethOf(wei: string) {
  const v = BigInt(wei);
  const whole = v / 10n ** 18n;
  const frac = (v % 10n ** 18n).toString().padStart(18, "0").slice(0, 4).replace(/0+$/, "");
  return `${num(Number(whole))}${frac ? `.${frac}` : ""} ETH`;
}

const summaryOf = (row: LaunchRow): Summary | null => (row.summary_json ? (JSON.parse(row.summary_json) as Summary) : null);
const quoteOf = (row: LaunchRow) => QUOTES[row.quote?.toLowerCase() ?? ""] ?? "?";
const symbolOf = (row: LaunchRow, s: Summary | null) => esc(cut(s?.symbol ?? row.symbol ?? "Unnamed", 24));

/** An aligned two-column block. It is set in monospace, so it holds no emoji (they break the columns). */
function table(rows: [string, string][]) {
  const w = Math.max(...rows.map(([k]) => k.length)) + 2;
  return `<pre>${rows.map(([k, v]) => esc(k.padEnd(w) + v)).join("\n")}</pre>`;
}

/** The test-trade result in plain words for the table, without an icon. */
function sellCell(s: SellBrief | undefined, liqZero: boolean): string {
  if (!s) return "not run yet";
  if (s.state === "read") return `sold back, -${pct(s.lossBps ?? 0)}`;
  if (s.state === "revert") return /no tokens arrived/.test(s.reason ?? "") ? (liqZero ? "no tokens (0 liquidity)" : "no tokens") : `${s.step ?? "trade"} reverts`;
  if (/^Only /.test(s.reason ?? "")) return "not simulated";
  return "not run yet";
}

/** One test-trade result in a line, with the icon chosen by the size of the loss. */
export function sellLine(s: SellBrief | undefined, liqZero = false): string {
  if (!s) return "⏳ not run yet";
  if (s.state === "read") {
    const l = s.lossBps ?? 0;
    return `${l <= 300 ? "✅" : l < 1500 ? "🟡" : "🔴"} Sold back · lost ${pct(l)}`;
  }
  if (s.state === "revert") {
    if (/no tokens arrived/.test(s.reason ?? "")) return `⛔ No tokens${liqZero ? " · no liquidity at the current price" : " came back from the buy"}`;
    return `⛔ ${cap(s.step ?? "trade")} reverts${s.reason ? ` · <i>${esc(cut(s.reason, 60))}</i>` : ""}`;
  }
  if (/^Only /.test(s.reason ?? "")) return "⚪ Not simulated (only ETH pairs for now)";
  return "⏳ not run yet";
}

/** The same result in a few words, for the watchlist. */
function sellShort(s: Summary | null) {
  if (!s) return "⏳ reading";
  const x = s.sell;
  if (x.state === "read") return `${(x.lossBps ?? 0) <= 300 ? "✅" : (x.lossBps ?? 0) < 1500 ? "🟡" : "🔴"} sold back −${pct(x.lossBps ?? 0)}`;
  if (x.state === "revert") return /no tokens arrived/.test(x.reason ?? "") ? "⛔ no tokens" : `⛔ ${x.step ?? "trade"} reverts`;
  return "⚪ not tested";
}

function links(row: LaunchRow, web: string): Button[] {
  const out: Button[] = [];
  if (isPublicUrl(web)) out.push({ text: "🌐 Full report", url: `${web}/launch/${row.id}` });
  out.push({ text: "🔍 Etherscan", url: row.token ? `https://etherscan.io/token/${row.token}` : `https://etherscan.io/tx/${row.tx}` });
  if (row.token) out.push({ text: "📈 Chart", url: `https://dexscreener.com/ethereum/${row.token}` });
  return out;
}

/** The first block HEXTRACE Launch's contracts existed in (Ethereum mainnet, 2026-12-19). */
export const LAUNCHPAD_FROM = 26_658_692;

/** Pages on the website for a launch: its report, and the launchpad page when it may be a HEXTRACE Launch token. */
export function webPages(row: LaunchRow, web: string): { label: string; url: string }[] {
  const sym = (row.symbol ?? "token").slice(0, 12);
  const out = [{ label: `🌐 $${sym} on HEXTRACE`, url: `${web}/launch/${row.id}` }];
  if (row.block >= LAUNCHPAD_FROM) {
    const l = JSON.parse(row.launch_json || "{}") as { auction?: string; key?: { fee: number; tickSpacing: number; hooks: string } };
    if (row.protocol === "uniswap-cca" && l.auction) out.push({ label: "⚖️ Sale page", url: `${web}/launchpad/auction?a=${l.auction}` });
    // An instant launch's pool: native ETH, 0.25% fee, tick spacing 25, no hook. The token page checks the rest.
    else if (row.protocol === "uniswap-v4" && row.token && l.key?.fee === 2500 && l.key.tickSpacing === 25 && /^0x0{40}$/i.test(l.key.hooks))
      out.push({ label: "⚡ Token page", url: `${web}/launchpad/token?t=${row.token}` });
  }
  return out;
}

/** Links to the website in the text when they cannot be buttons (the site still runs on this computer). */
const reportLine = (row: LaunchRow, web: string) => (isPublicUrl(web) ? [] : [webPages(row, web).map((p) => `<a href="${esc(p.url)}">${esc(p.label)}</a>`).join("  ·  ")]);

type Pin = Pick<ReportRow, "pin_block" | "read" | "unknown" | "revert">;

/** A launch at a glance: the card shown after a scan, a /watch, a refresh or a tap in the watchlist. */
export function card(row: LaunchRow, rep: Pin | undefined, o: { web: string; watching: boolean; top?: string; now?: number }): Msg {
  const s = summaryOf(row);
  const L: string[] = [];
  if (o.top) L.push(o.top, "");
  L.push(`🔭 <b>$${symbolOf(row, s)}</b> / ${quoteOf(row)}  ·  ${PROTOCOL[row.protocol] ?? esc(row.protocol)}`);
  const meta = [
    s?.name && s.name !== s.symbol ? esc(cut(s.name, 32)) : null,
    s?.fee?.kind === "dynamic" ? "dynamic fee" : s?.fee?.kind === "static" ? `fee ${s.fee.percent}%` : null,
    ago(row.first_seen, o.now),
  ].filter(Boolean);
  L.push(`<i>${meta.join(" · ")}</i>`);

  if (!s || !rep) {
    L.push("", "⏳ <b>Reading this launch…</b>", "The first report lands within a block or two. Tap 🔄 Refresh in a minute.");
  } else {
    const liqZero = s.liquidity.active === "0";
    // One line that answers the first question, then the detail in an aligned table.
    L.push("", `<b>${sellLine(s.sell, liqZero)}</b>`);
    const rows: [string, string][] = [];
    const later = s.sellLater.state === "read" && s.sell.state === "read" && s.sellLater.lossBps === s.sell.lossBps ? "same loss" : sellCell(s.sellLater, liqZero);
    rows.push(["Test buy", "0.05 ETH"], ["20 blocks on", later]);
    if (s.liquidity.state === "read") {
      rows.push(["Liquidity", liqZero ? "0 at current price" : "in range"]);
      if (s.liquidity.quoteReserve !== undefined) rows.push(["ETH in pool", ethOf(s.liquidity.quoteReserve)]);
      if (s.liquidity.lpFeeNow !== undefined) rows.push(["LP fee", `${(s.liquidity.lpFeeNow / 10_000).toFixed(2)}%`]);
    }
    if (s.firstBlocks.state === "read") rows.push(["First 3 blocks", `${pct(s.firstBlocks.shareBps ?? 0)} · ${plural(s.firstBlocks.wallets ?? 0, "wallet")}`]);
    if (row.protocol === "uniswap-v4") rows.push(["Hook", s.hook ? `${s.hook.set}/14${s.hook.returnsDelta ? ` · ${s.hook.returnsDelta} move amounts` : ""}` : "none"]);
    if (s.funding)
      rows.push([
        "Creator ETH",
        s.funding.state !== "read" ? "not read yet" : s.funding.stoppedAt ? `${cut(s.funding.stoppedAt, 18)}` : `unnamed · ${plural(s.funding.hops ?? 0, "hop")}`,
      ]);
    L.push(table(rows));
  }
  if (row.token) L.push("", `CA <code>${row.token}</code>`);
  if (rep) L.push(`📌 Block ${num(rep.pin_block)} · ${rep.read} read · ${rep.unknown} unknown`);
  L.push(...reportLine(row, o.web), "<i>Facts, not advice.</i>");

  return {
    text: L.join("\n"),
    keyboard: [
      links(row, o.web),
      ...(isPublicUrl(o.web) && webPages(row, o.web).length > 1 ? [[{ text: webPages(row, o.web)[1].label, url: webPages(row, o.web)[1].url }]] : []),
      ...(rep ? sectionButtons(row.id) : []),
      [o.watching ? { text: "🔕 Unwatch", callback_data: `u:${row.id}` } : { text: "🔔 Watch", callback_data: `w:${row.id}` }, { text: "🔄 Refresh", callback_data: `r:${row.id}` }],
    ],
  };
}

// Icons for the alert sentences written by diff.ts.
const ALERT_ICONS: [RegExp, string][] = [
  [/^Active liquidity fell to 0/, "🔴"],
  [/^Active liquidity fell/, "📉"],
  [/^LP fee changed/, "⚙️"],
  [/proxy implementation/, "🧩"],
  [/^owner\(\) changed/, "👤"],
  [/^Total supply changed/, "🪙"],
  [/now reverts/, "⛔"],
  [/works again/, "✅"],
  [/^Round-trip loss moved/, "📊"],
];

/** A change alert. The block is named once at the bottom instead of in every line. */
export function alert(row: LaunchRow, lines: string[], o: { web: string }): Msg {
  const s = summaryOf(row);
  const block = lines.map((l) => /at block ([\d,]+)\.?$/.exec(l)?.[1]).find(Boolean);
  const body = lines.map((l) => `${ALERT_ICONS.find(([re]) => re.test(l))?.[1] ?? "•"} ${esc(l.replace(/ at block [\d,]+\.?$/, ""))}`);
  return {
    text: [
      `🔔 <b>$${symbolOf(row, s)}</b> / ${quoteOf(row)} · ${lines.length === 1 ? "a fact changed" : `${lines.length} facts changed`}`,
      ...(row.token ? [`<code>${row.token}</code>`] : []),
      "",
      ...body,
      "",
      ...(block ? [`📌 Block ${block}`] : []),
      ...reportLine(row, o.web),
      "<i>Facts, not advice.</i>",
    ].join("\n"),
    keyboard: [
      links(row, o.web),
      [
        { text: "🔕 Unwatch", callback_data: `u:${row.id}` },
        { text: "🔄 Refresh", callback_data: `r:${row.id}` },
      ],
    ],
  };
}

/** The chat's watchlist, with a button per launch to open its card or stop watching it. */
export function listView(rows: LaunchRow[], o: { now?: number } = {}): Msg {
  if (!rows.length)
    return {
      text: ["📭 <b>Your watchlist is empty</b>", "", "Paste a token address, pool ID or launch tx here to scan it, then tap 🔔 Watch."].join("\n"),
      keyboard: [[{ text: "❓ How it works", callback_data: "h" }]],
    };
  const shown = rows.slice(0, 10);
  return {
    text: [
      `📋 <b>Your watchlist</b> · ${plural(rows.length, "launch")}`,
      "",
      ...shown.flatMap((r, i) => {
        const s = summaryOf(r);
        return [`${i + 1}. <b>$${symbolOf(r, s)}</b>/${quoteOf(r)} · ${sellShort(s)} · ${ago(r.first_seen, o.now)}`, `    <code>${r.id}</code>`];
      }),
      ...(rows.length > shown.length ? ["", `+ ${plural(rows.length - shown.length, "more launch")}`] : []),
    ].join("\n"),
    keyboard: [
      ...shown.map((r) => {
        const sym = cut(summaryOf(r)?.symbol ?? r.symbol ?? "?", 14);
        return [
          { text: `📊 $${sym}`, callback_data: `c:${r.id}` },
          { text: `❌ Remove $${sym}`, callback_data: `x:${r.id}` },
        ];
      }),
      [{ text: "🗑 Remove all", callback_data: "X" }],
    ],
  };
}

/** The main menu: what /start and /menu show in a private chat. */
export const MENU: Button[][] = [
  [
    { text: "🚀 Launch a token", callback_data: "L" },
    { text: "🔎 Check a token", callback_data: "S" },
  ],
  [
    { text: "🟢 Latest launches", callback_data: "N" },
    { text: "⚖️ Live sales", callback_data: "V" },
  ],
  [
    { text: "📋 Watchlist", callback_data: "l" },
    { text: "💰 My launches", callback_data: "M" },
  ],
  [
    { text: "🧾 My bids", callback_data: "B" },
    { text: "⚙️ Settings", callback_data: "G" },
  ],
  [{ text: "❓ Help", callback_data: "h" }],
];

export function welcome(_web: string): Msg {
  return {
    text: [
      "👋 <b>Welcome to HEXTRACE</b>",
      "The launch inspector for Ethereum, and a place to launch your own token on Uniswap.",
      "",
      "🔎 <b>Check</b> · paste any token address and get its facts: a test buy and sell, the pool, the hook, the first buyers, where the creator's ETH came from",
      "🔔 <b>Watch</b> · get a message when something important changes",
      "🚀 <b>Launch</b> · instant or fair launch on Uniswap's own contracts, liquidity locked for good, 0% HEXTRACE fee",
      "💰 <b>My launches</b> · your tokens and the fees ready to claim",
      "",
      "<i>Facts, not advice. This bot never asks for keys and never trades.</i>",
    ].join("\n"),
    keyboard: MENU,
  };
}

/** /start in a group: only what makes sense there. */
export function groupWelcome(bot: string | null): Msg {
  const at = bot ? `@${bot}` : "";
  return {
    text: [
      "👋 <b>HEXTRACE is in this group</b>",
      "",
      `🔎 <code>/scan${at} 0x…</code> · facts for a token, pool or launch tx`,
      `🟢 <code>/latest${at}</code> · the newest launches on Ethereum`,
      `🔔 <code>/watch${at} 0x…</code> · this group gets a message when something important changes`,
      `🚀 <code>/launch${at}</code> · launch a token on HEXTRACE Launch`,
      "",
      "💡 To scan addresses pasted without a command, an admin can turn off privacy mode for the bot in @BotFather (/setprivacy).",
      "<i>Facts, not advice.</i>",
    ].join("\n"),
  };
}

/** Where to launch: two buttons to the website (text links while the site runs on this computer). */
export function launchMenu(web: string): Msg {
  const u = { instant: `${web}/launchpad/new/instant`, sale: `${web}/launchpad/new/sale`, docs: `${web}/docs#launch`, mine: `${web}/launchpad/mine` };
  const pub = isPublicUrl(web);
  const L = [
    "🚀 <b>Launch a token on HEXTRACE Launch</b>",
    "Uniswap's own contracts. You sign once, in your own wallet, on the website.",
    "",
    "⚡ <b>Instant launch</b>",
    "Trades in the launch block. 1B supply, all of it in a Uniswap v4 pool. You earn 0.25% of every swap.",
    "",
    "⚖️ <b>Fair launch</b>",
    "A sale first, then the pool. Half the supply is sold in an auction; miss the target and every bidder is refunded in full. You earn 0.3% of every swap.",
    "",
    "🔒 Liquidity locked for good · 🧾 0% HEXTRACE fee · 🧪 the launch is simulated before you sign",
    "",
    "👇 Pick one and I will ask the details here, then send you the launch page filled in. You sign in your own wallet.",
  ];
  if (!pub) L.push("", `Or straight to the website: <a href="${esc(u.instant)}">Instant</a> · <a href="${esc(u.sale)}">Fair launch</a> · <a href="${esc(u.docs)}">How it works</a>`);
  return {
    text: L.join("\n"),
    keyboard: [
      [
        { text: "⚡ Instant launch", callback_data: "lw:i" },
        { text: "⚖️ Fair launch", callback_data: "lw:s" },
      ],
      ...(pub ? [[{ text: "📖 How it works", url: u.docs }]] : []),
      [{ text: "💰 My launches", callback_data: "M" }],
    ],
  };
}

/** The newest launches with a token, each with a button to its card. */
export function latestView(rows: LaunchRow[], o: { now?: number } = {}): Msg {
  if (!rows.length) return { text: "⏳ <b>No launches stored yet.</b> The first ones appear within a block or two." };
  return {
    text: [
      "🟢 <b>Latest launches on Ethereum</b>",
      "",
      ...rows.map((r) => {
        const s = summaryOf(r);
        return `<b>$${symbolOf(r, s)}</b>/${quoteOf(r)} · ${sellShort(s)} · ${ago(r.first_seen, o.now)}`;
      }),
      "",
      "<i>Tap one for its facts.</i>",
    ].join("\n"),
    keyboard: chunk(
      rows.map((r) => ({ text: `$${cut(summaryOf(r)?.symbol ?? r.symbol ?? "?", 12)}`, callback_data: `c:${r.id}` })),
      3,
    ),
  };
}

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** Token amounts (18 decimals, as decimal strings) in a short form: 1.2B, 340.5M, 12,345.67. */
export function compact(raw: string | bigint): string {
  const v = BigInt(raw);
  const whole = v / 10n ** 18n;
  if (whole >= 1_000_000_000n) return `${(Number(whole / 10_000_000n) / 100).toLocaleString("en-US")}B`;
  if (whole >= 1_000_000n) return `${(Number(whole / 10_000n) / 100).toLocaleString("en-US")}M`;
  const frac = (v % 10n ** 18n).toString().padStart(18, "0").slice(0, 2).replace(/0+$/, "");
  return `${num(Number(whole))}${frac ? `.${frac}` : ""}`;
}

/** One of the wallet's HEXTRACE Launch tokens, as /api/bot/mine returns it. */
export type MineItem = {
  kind: "sale" | "instant";
  token: string;
  symbol: string;
  name: string;
  href: string;
  status: { label: string };
  fees: { eth: string; token: string };
  sale?: { raised: string; target: string; graduated: boolean; migrated: boolean };
};

export const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** "My launches": the tokens a wallet created on HEXTRACE Launch and the fees waiting in the vault. */
export function mineView(wallet: string, items: MineItem[] | null, web: string): Msg {
  const pub = isPublicUrl(web);
  const keyboard: Button[][] = [
    [
      { text: "🔄 Refresh", callback_data: "M" },
      { text: "🔁 Other wallet", callback_data: "W" },
    ],
    ...(pub ? [[{ text: "💰 Claim on the website", url: `${web}/launchpad/mine` }]] : []),
  ];
  if (items === null)
    return { text: `💰 <b>My launches</b> · <code>${shortAddr(wallet)}</code>\n\n⚠️ The launch list could not be read right now. Try 🔄 in a minute.`, keyboard };
  if (!items.length)
    return {
      text: [
        `💰 <b>My launches</b> · <code>${shortAddr(wallet)}</code>`,
        "",
        "No token launched from this wallet on HEXTRACE Launch yet.",
        "A token counts as yours when this wallet signed its launch; the token itself records that and it cannot be changed.",
      ].join("\n"),
      keyboard: [[{ text: "🚀 Launch a token", callback_data: "L" }], ...keyboard],
    };
  const eth = items.reduce((t, i) => t + BigInt(i.fees.eth), 0n);
  return {
    text: [
      `💰 <b>My launches</b> · <code>${shortAddr(wallet)}</code> · ${plural(items.length, "token")}`,
      "",
      ...items.slice(0, 12).flatMap((i) => {
        const fees = BigInt(i.fees.eth) > 0n || BigInt(i.fees.token) > 0n ? `fees ready ${ethOf(i.fees.eth)}${BigInt(i.fees.token) > 0n ? ` + ${compact(i.fees.token)} ${esc(i.symbol)}` : ""}` : "no fees yet";
        const sale = i.kind === "sale" && i.sale && !i.sale.migrated ? ` · raised ${ethOf(i.sale.raised)} of ${ethOf(i.sale.target)}` : "";
        return [`${i.kind === "instant" ? "⚡" : "⚖️"} <b>$${esc(cut(i.symbol, 16))}</b> · ${esc(i.status.label)}${sale}`, `    ${fees}`];
      }),
      "",
      `🧾 Total fees ready to claim: <b>${ethOf(eth.toString())}</b>`,
      ...(pub ? [] : [`💰 <a href="${esc(`${web}/launchpad/mine`)}">Claim on the website</a>`]),
      "<i>Only this wallet can claim them, on the website, in its own wallet.</i>",
    ].join("\n"),
    keyboard,
  };
}

/** A HEXTRACE Launch sale, as /api/bot/sales returns it. */
export type SaleItem = {
  auction: string;
  token: string;
  name: string;
  symbol: string;
  startBlock: string;
  endBlock: string;
  target: string;
  raised: string;
  graduated: boolean;
  migrated: boolean;
};

const blocksTo = (n: bigint) => {
  const m = Number(n) / 5;
  return m < 60 ? `${Math.max(1, Math.round(m))} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
};

/** The phase of a sale in a few words. */
export function salePhase(s: SaleItem, head: bigint): string {
  const start = BigInt(s.startBlock);
  const end = BigInt(s.endBlock);
  if (head < start) return `opens in ${blocksTo(start - head)}`;
  if (head < end) return `live · ends in ${blocksTo(end - head)}`;
  if (!s.graduated) return "ended below target · refunds open";
  return s.migrated ? "trading on Uniswap" : "target reached · pool next";
}

/** Live and recent HEXTRACE Launch sales, each with a button to its details. */
export function salesView(items: SaleItem[] | null, head: bigint, web: string): Msg {
  if (items === null) return { text: "⚖️ <b>Live sales</b>\n\n⚠️ The sales could not be read right now. Try again in a minute.", keyboard: [[{ text: "🔄 Try again", callback_data: "V" }]] };
  if (!items.length)
    return { text: "⚖️ <b>Live sales</b>\n\nNo fair-launch sale on HEXTRACE Launch yet.", keyboard: [[{ text: "🚀 Launch a token", callback_data: "L" }]] };
  const shown = items.slice(0, 8);
  return {
    text: [
      "⚖️ <b>HEXTRACE Launch sales</b>",
      "",
      ...shown.map((s) => `<b>$${esc(cut(s.symbol, 14))}</b> · ${salePhase(s, head)} · ${ethOf(s.raised)} of ${ethOf(s.target)}`),
      "",
      "<i>Tap one for its details and the link to bid.</i>",
    ].join("\n"),
    keyboard: [
      ...chunk(
        shown.map((s) => ({ text: `$${cut(s.symbol, 12)}`, callback_data: `s:${s.auction}` })),
        3,
      ),
      [{ text: "🔄 Refresh", callback_data: "V" }, ...(isPublicUrl(web) ? [{ text: "🌐 All launches", url: `${web}/launchpad` }] : [])],
    ],
  };
}

/** One sale in detail, with the link to bid on the website and a button to get its phase alerts. */
export function saleView(s: SaleItem, head: bigint, web: string, watchId: string | null): Msg {
  const url = `${web}/launchpad/auction?a=${s.auction}`;
  const pub = isPublicUrl(web);
  return {
    text: [
      `⚖️ <b>$${esc(cut(s.symbol, 20))}</b> · ${esc(cut(s.name, 32))}`,
      `<code>${s.token}</code>`,
      "",
      table([
        ["Phase", salePhase(s, head)],
        ["Raised", ethOf(s.raised)],
        ["Target", ethOf(s.target)],
        ["Opens at block", num(Number(s.startBlock))],
        ["Ends at block", num(Number(s.endBlock))],
      ]),
      "",
      "A bid is a budget and a max price. Miss the target and every bidder takes back 100% of their ETH.",
      ...(pub ? [] : ["", `👉 <a href="${esc(url)}">Open the sale to bid</a>`]),
      "<i>Facts, not advice. You bid in your own wallet on the website.</i>",
    ].join("\n"),
    keyboard: [
      ...(pub ? [[{ text: "🙋 Bid on the website", url }]] : []),
      [...(watchId ? [{ text: "🔔 Alerts for this sale", callback_data: `w:${watchId}` }] : []), { text: "⬅️ All sales", callback_data: "V" }],
    ],
  };
}

/** A bid of the wallet this chat follows, as /api/bot/bids returns it. */
export type BidItem = { auction: string; symbol: string; id: string; amount: string; phase: "live" | "graduated" | "missed"; exited: boolean; claimed: boolean; tokens: string; refund: string | null };

/** "My bids": every bid of the wallet in HEXTRACE Launch sales, and what it can do now. */
export function bidsView(wallet: string, items: BidItem[] | null, web: string): Msg {
  const keyboard: Button[][] = [
    [
      { text: "🔄 Refresh", callback_data: "B" },
      { text: "🔁 Other wallet", callback_data: "W" },
    ],
  ];
  const head = `🧾 <b>My bids</b> · <code>${shortAddr(wallet)}</code>`;
  if (items === null) return { text: `${head}\n\n⚠️ The bids could not be read right now. Try 🔄 in a minute.`, keyboard };
  if (!items.length) return { text: `${head}\n\nNo bid from this wallet in a HEXTRACE Launch sale.`, keyboard: [[{ text: "⚖️ Live sales", callback_data: "V" }], ...keyboard] };
  const now = (b: BidItem) =>
    b.phase === "live"
      ? "in the sale"
      : b.phase === "missed"
        ? b.exited
          ? `refunded ${ethOf(b.refund ?? b.amount)}`
          : "👉 take your ETH back"
        : b.claimed
          ? `claimed ${compact(b.tokens)} $${esc(b.symbol)}`
          : b.exited
            ? "👉 claim your tokens"
            : "👉 settle, then claim";
  return {
    text: [
      head,
      "",
      ...items.slice(0, 12).map((b) => `<b>$${esc(cut(b.symbol, 14))}</b> · bid #${b.id} · ${ethOf(b.amount)} · ${now(b)}`),
      "",
      ...(isPublicUrl(web) ? [] : [`👉 <a href="${esc(`${web}/launchpad/bids`)}">Open My bids on the website</a>`]),
      "<i>Refunds and claims are signed in your own wallet on the website.</i>",
    ].join("\n"),
    keyboard: [...(isPublicUrl(web) ? [[{ text: "🌐 Settle on the website", url: `${web}/launchpad/bids` }]] : []), ...keyboard],
  };
}

export function askWallet(): Msg {
  return {
    text: [
      "💰 <b>Which wallet launched your tokens?</b>",
      "Send <code>/mine 0x…</code> with its address. Only the address, never a key or seed phrase.",
      "",
      "I remember it for this chat, show your HEXTRACE Launch tokens with their fees, and tell you when new fees are ready to claim.",
    ].join("\n"),
  };
}

export function settingsView(o: { daily: boolean; wallet: string | null }): Msg {
  return {
    text: [
      "⚙️ <b>Settings</b>",
      "",
      `🗞 Daily digest: <b>${o.daily ? "on" : "off"}</b> · one message a day around 08:00 WIB (01:00 UTC)`,
      `💰 Wallet for My launches: ${o.wallet ? `<code>${shortAddr(o.wallet)}</code>` : "<b>none</b>"}`,
      "🔔 Watches end on their own: after 24 hours, or 7 days for a sale",
    ].join("\n"),
    keyboard: [
      [o.daily ? { text: "🗞 Turn the digest off", callback_data: "d:0" } : { text: "🗞 Turn the digest on", callback_data: "d:1" }],
      [o.wallet ? { text: "🧹 Forget my wallet", callback_data: "W:-" } : { text: "💰 Set my wallet", callback_data: "W" }],
    ],
  };
}

/** One sale phase, announced once to everyone watching the sale. */
export function saleAlert(row: LaunchRow, event: string, x: { raised: string; target: string | null; endBlock: string }, o: { web: string }): Msg {
  const s = summaryOf(row);
  const raised = `${ethOf(x.raised)}${x.target ? ` of the ${ethOf(x.target)} target` : ""}`;
  const lines: Record<string, string> = {
    open: `🟢 <b>The sale is open.</b> Bids are accepted from now until block ${num(Number(x.endBlock))}.`,
    ending: `⏳ <b>About 10 minutes left in the sale.</b> Raised so far: ${raised}.`,
    "ended-ok": `🎯 <b>The sale ended and reached its target.</b> Raised ${raised}. The Uniswap pool can be created a few blocks from now.`,
    "ended-miss": `↩️ <b>The sale ended below its target.</b> Raised ${raised}. No pool is made; every bidder can take back 100% of their ETH now.`,
    claim: "🪙 <b>Tokens can be claimed now</b> by everyone whose bid was filled.",
    pool: "🌊 <b>The pool is live.</b> The token now trades on Uniswap, with its liquidity locked for good.",
  };
  return {
    text: [
      `🔔 <b>$${symbolOf(row, s)}</b> · fair launch`,
      ...(row.token ? [`<code>${row.token}</code>`] : []),
      "",
      lines[event] ?? esc(event),
      "",
      ...reportLine(row, o.web),
      "<i>Facts, not advice.</i>",
    ].join("\n"),
    keyboard: [links(row, o.web), [{ text: "🔕 Unwatch", callback_data: `u:${row.id}` }]],
  };
}

/** A watch that ran out, with a button to start it again. */
export function watchEnded(row: LaunchRow, hours: number): Msg {
  const s = summaryOf(row);
  return {
    text: `🔕 <b>Stopped watching $${symbolOf(row, s)}</b> after ${hours >= 48 ? `${hours / 24} days` : `${hours} hours`}. Tap to keep watching.`,
    keyboard: [[{ text: "🔔 Watch again", callback_data: `w:${row.id}` }]],
  };
}

/** New fees in the vault for the wallet this chat follows. */
export function feesAlert(wallet: string, added: string, total: string, web: string): Msg {
  const pub = isPublicUrl(web);
  return {
    text: [
      `💰 <b>New fees ready to claim</b> · <code>${shortAddr(wallet)}</code>`,
      "",
      `+${ethOf(added)} since the last message · ${ethOf(total)} in total`,
      ...(pub ? [] : [`💰 <a href="${esc(`${web}/launchpad/mine`)}">Claim on the website</a>`]),
    ].join("\n"),
    keyboard: [[{ text: "💰 My launches", callback_data: "M" }, ...(pub ? [{ text: "Claim", url: `${web}/launchpad/mine` }] : [])]],
  };
}

/** The daily digest: the last 24 hours of launches in a few numbers, and the newest ones whose sell worked. */
export function digest(rows: LaunchRow[], o: { date: string; now?: number }): Msg {
  const withToken = rows.filter((r) => r.token);
  const sums = withToken.map((r) => summaryOf(r));
  const sold = sums.filter((s) => s?.sell.state === "read").length;
  const reverts = sums.filter((s) => s?.sell.state === "revert").length;
  const working = withToken.filter((r) => summaryOf(r)?.sell.state === "read").slice(0, 5);
  return {
    text: [
      `🗞 <b>HEXTRACE daily</b> · ${esc(o.date)}`,
      "The last 24 hours of launches on Ethereum",
      "",
      table([
        ["New pools and sales", num(rows.length)],
        ["With a token", num(withToken.length)],
        ["Sold back in the test", num(sold)],
        ["Reverts or no tokens", num(reverts)],
        ["Not tested", num(withToken.length - sold - reverts)],
      ]),
      ...(working.length
        ? ["", "<b>Newest with a working test sell</b>", ...working.map((r) => `• <b>$${symbolOf(r, summaryOf(r))}</b>/${quoteOf(r)} · ${sellShort(summaryOf(r))} · ${ago(r.first_seen, o.now)}`)]
        : []),
      "",
      "<i>Facts, not advice. Turn this off in ⚙️ Settings.</i>",
    ].join("\n"),
    keyboard: [
      [
        { text: "🟢 Latest launches", callback_data: "N" },
        { text: "⚙️ Settings", callback_data: "G" },
      ],
    ],
  };
}

export function help(): Msg {
  return {
    text: [
      "❓ <b>Commands</b>",
      "/menu · the main menu",
      "/launch · launch a token (instant or fair launch)",
      "/scan &lt;token, pool or tx&gt; · facts for a launch",
      "/latest · the newest launches",
      "/watch &lt;token, pool or tx&gt; · get messages when it changes",
      "/list · your watchlist  ·  /unwatch &lt;id&gt;",
      "/mine &lt;wallet&gt; · your HEXTRACE Launch tokens and fees",
      "/daily on|off · the daily digest",
      "",
      "💡 Or just paste a token address, pool ID or launch tx.",
      "",
      "<b>A watched launch messages you when</b>",
      "🔴 liquidity at the current price drops to 0 or by half",
      "⛔ the test sell starts failing, or ✅ works again",
      "📊 the round-trip loss moves by 5 points or more",
      "⚙️ the LP fee moves by 1 point or more",
      "🪙 the total supply moves by 1% or more",
      "👤 the owner changes · 🧩 a proxy points to new code",
      "🔔 a sale opens, is about to end, ends, or its pool goes live",
      "",
      "<i>At most one message per launch per hour (failing sells and liquidity at 0 go out at once). Watches end after 24 hours, 7 days for a sale.</i>",
    ].join("\n"),
    keyboard: [
      [
        { text: "📋 Watchlist", callback_data: "l" },
        { text: "🏠 Menu", callback_data: "m" },
      ],
    ],
  };
}
