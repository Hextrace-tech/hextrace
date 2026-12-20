import { describe, expect, it } from "vitest";
import type { LaunchRow } from "../src/store.ts";
import type { Summary } from "../src/summary.ts";
import { newPhases, salePhases, type SaleState } from "../src/sale.ts";
import { SECTIONS, sectionView } from "../src/tgdetail.ts";
import { answer, choose, done, launchUrl, prompt, startWizard, summary as wizardSummary } from "../src/tgwizard.ts";
import {
  type MineItem,
  type Msg,
  alert,
  bidsView,
  card,
  digest,
  feesAlert,
  groupWelcome,
  help,
  isPublicUrl,
  latestView,
  launchMenu,
  listView,
  mineView,
  saleAlert,
  saleView,
  salesView,
  settingsView,
  visibleLength,
  watchEnded,
  welcome,
} from "../src/tgcard.ts";

const NOW = Date.parse("2026-12-17T17:00:00Z");
const TOKEN = "0xA9032918600Ea011Bb99992E673C3e202c1ED553";

const summary = (over: Partial<Summary> = {}): Summary => ({
  symbol: "HALV",
  name: "halv",
  sell: { state: "read", lossBps: 199, others: 0 },
  sellLater: { state: "read", lossBps: 199, others: 0 },
  liquidity: { state: "read", active: "12214822726999336209044", lpFeeNow: 0 },
  firstBlocks: { state: "read", wallets: 0, shareBps: 0 },
  hook: { flags: 10444, set: 6, returnsDelta: 2 },
  fee: { kind: "static", raw: 0, percent: 0 },
  funding: { state: "read", stoppedAt: "Bybit", hops: 1 },
  ...over,
});

const row = (s: Summary | null, over: Partial<LaunchRow> = {}): LaunchRow => ({
  id: "26651252-251",
  block: 26651252,
  tx: `0x${"5e".repeat(32)}`,
  protocol: "uniswap-v4",
  token: TOKEN,
  quote: "0x0000000000000000000000000000000000000000",
  pool: null,
  pool_id: `0x${"5b".repeat(32)}`,
  symbol: s?.symbol ?? null,
  first_seen: "2026-12-17T16:28:00Z",
  launch_json: "{}",
  checks: 2,
  next_check_block: null,
  report_block: 26651273,
  read: 18,
  unknown: 3,
  revert: 0,
  summary_json: s ? JSON.stringify(s) : null,
  ...over,
});
const pin = { pin_block: 26651273, read: 18, unknown: 3, revert: 0 };

// Telegram's HTML mode accepts only a few tags and rejects the whole message if one is unclosed.
function wellFormed(m: Msg) {
  const tags = [...m.text.matchAll(/<\/?([a-z-]+)[^>]*>/g)];
  const stack: string[] = [];
  for (const t of tags) {
    expect(["b", "i", "code", "pre", "a"]).toContain(t[1]);
    if (t[0].startsWith("</")) expect(stack.pop()).toBe(t[1]);
    else stack.push(t[1]);
  }
  expect(stack).toEqual([]);
  for (const b of m.keyboard?.flat() ?? []) {
    if (b.url) expect(isPublicUrl(b.url)).toBe(true);
    if (b.callback_data) expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64);
  }
}

describe("telegram messages", () => {
  it("knows which links Telegram accepts as buttons", () => {
    expect(isPublicUrl("https://hextrace.xyz")).toBe(true);
    expect(isPublicUrl("http://localhost:4600")).toBe(false);
    expect(isPublicUrl("https://192.168.100.8:4600")).toBe(false);
    expect(isPublicUrl("http://hextrace.xyz")).toBe(false);
  });

  it("draws a launch card with the facts and the buttons", () => {
    const m = card(row(summary()), pin, { web: "https://hextrace.xyz", watching: false, now: NOW });
    wellFormed(m);
    expect(m.text).toContain("<b>$HALV</b> / ETH  ·  Uniswap v4");
    expect(m.text).toContain(`CA <code>${TOKEN}</code>`);
    expect(m.text).toContain("<b>✅ Sold back · lost 1.99%</b>");
    expect(m.text).toContain("20 blocks on    same loss");
    expect(m.text).toContain("Hook            6/14 · 2 move amounts");
    expect(m.text).toContain("Creator ETH     Bybit");
    expect(m.text).toContain("📌 Block 26,651,273");
    expect(m.text).toContain("32m ago");
    expect(m.keyboard?.[0].map((b) => b.text)).toEqual(["🌐 Full report", "🔍 Etherscan", "📈 Chart"]);
    expect(m.keyboard?.[1].map((b) => b.callback_data)).toEqual(["v:t:26651252-251", "v:p:26651252-251", "v:b:26651252-251", "v:k:26651252-251"]);
    expect(m.keyboard?.at(-1)?.[0]).toEqual({ text: "🔔 Watch", callback_data: "w:26651252-251" });
  });

  it("keeps a localhost report link in the text, not in a button", () => {
    const m = card(row(summary()), pin, { web: "http://localhost:4600", watching: true, now: NOW });
    wellFormed(m);
    expect(m.text).toContain('<a href="http://localhost:4600/launch/26651252-251">🌐 $HALV on HEXTRACE</a>');
    expect(m.keyboard?.[0].map((b) => b.text)).toEqual(["🔍 Etherscan", "📈 Chart"]);
    expect(m.keyboard?.at(-1)?.[0].text).toBe("🔕 Unwatch");
  });

  it("says why a test buy gave no tokens, and escapes token text", () => {
    const s = summary({
      symbol: "<b>X&Y",
      sell: { state: "revert", step: "buy", reason: "the buy succeeded but no tokens arrived" },
      sellLater: { state: "revert", step: "buy", reason: "the buy succeeded but no tokens arrived" },
      liquidity: { state: "read", active: "0", lpFeeNow: 3000 },
    });
    const m = card(row(s), pin, { web: "http://localhost:4600", watching: false, now: NOW });
    wellFormed(m);
    expect(m.text).toContain("$&lt;b&gt;X&amp;Y");
    expect(m.text).toContain("⛔ No tokens · no liquidity at the current price");
    expect(m.text).toContain("0 at current price");
  });

  it("shows a reading state before the first report", () => {
    const m = card(row(null), undefined, { web: "http://localhost:4600", watching: true, now: NOW });
    wellFormed(m);
    expect(m.text).toContain("Reading this launch");
  });

  it("turns change lines into an alert with icons and one block line", () => {
    const m = alert(row(summary()), ["Active liquidity fell to 0 at block 26,651,300.", "LP fee changed from 0.30% to 5.00% at block 26,651,300."], {
      web: "https://hextrace.xyz",
    });
    wellFormed(m);
    expect(m.text).toContain("2 facts changed");
    expect(m.text).toContain("🔴 Active liquidity fell to 0\n");
    expect(m.text).toContain("⚙️ LP fee changed from 0.30% to 5.00%");
    expect(m.text).toContain("📌 Block 26,651,300");
  });

  it("lists watched launches with a button each", () => {
    const m = listView([row(summary())], { now: NOW });
    wellFormed(m);
    expect(m.text).toContain("1. <b>$HALV</b>/ETH · ✅ sold back −1.99% · 32m ago");
    expect(m.keyboard).toEqual([
      [
        { text: "📊 $HALV", callback_data: "c:26651252-251" },
        { text: "❌ Remove $HALV", callback_data: "x:26651252-251" },
      ],
      [{ text: "🗑 Remove all", callback_data: "X" }],
    ]);
    wellFormed(listView([]));
  });

  it("writes a welcome and a help message Telegram accepts", () => {
    wellFormed(welcome("http://localhost:4600"));
    wellFormed(welcome("https://hextrace.xyz"));
    wellFormed(help());
    wellFormed(groupWelcome("HextraceWatchBot"));
    expect(welcome("x").keyboard?.flat().map((b) => b.callback_data)).toEqual(["L", "S", "N", "V", "l", "M", "B", "G", "h"]);
  });

  it("sends the launch buttons to the website, as links while it runs locally", () => {
    const pub = launchMenu("https://hextrace.xyz");
    wellFormed(pub);
    expect(pub.keyboard?.[0]).toEqual([
      { text: "⚡ Instant launch", callback_data: "lw:i" },
      { text: "⚖️ Fair launch", callback_data: "lw:s" },
    ]);
    const local = launchMenu("http://localhost:4600");
    wellFormed(local);
    expect(local.text).toContain('<a href="http://localhost:4600/launchpad/new/instant">Instant</a>');
  });

  it("lists the latest launches with a button each, three per row", () => {
    const rows = [1, 2, 3, 4].map((i) => row(summary({ symbol: `T${i}` }), { id: `1-${i}` }));
    const m = latestView(rows, { now: NOW });
    wellFormed(m);
    expect(m.text).toContain("<b>$T1</b>/ETH · ✅ sold back −1.99%");
    expect(m.keyboard?.map((r) => r.length)).toEqual([3, 1]);
  });

  it("shows a wallet's launches with their fees, and the empty and error cases", () => {
    const items: MineItem[] = [
      { kind: "instant", token: TOKEN, symbol: "BSLT", name: "Basalt", href: "/x", status: { label: "Trading" }, fees: { eth: "12300000000000000", token: "1500000000000000000000000" } },
      {
        kind: "sale",
        token: TOKEN,
        symbol: "SALE",
        name: "Sale",
        href: "/y",
        status: { label: "Sale live" },
        fees: { eth: "0", token: "0" },
        sale: { raised: "250000000000000000", target: "500000000000000000", graduated: false, migrated: false },
      },
    ];
    const w = "0x2d66a74b2d1eb69d5A2cEAB92B6Adea2A6C9b998";
    const m = mineView(w, items, "http://localhost:4600");
    wellFormed(m);
    expect(m.text).toContain("⚡ <b>$BSLT</b> · Trading");
    expect(m.text).toContain("fees ready 0.0123 ETH + 1.5M BSLT");
    expect(m.text).toContain("⚖️ <b>$SALE</b> · Sale live · raised 0.25 ETH of 0.5 ETH");
    expect(m.text).toContain("Total fees ready to claim: <b>0.0123 ETH</b>");
    wellFormed(mineView(w, [], "https://hextrace.xyz"));
    expect(mineView(w, null, "x").text).toContain("could not be read");
    wellFormed(feesAlert(w, "2000000000000000", "14300000000000000", "https://hextrace.xyz"));
  });

  it("toggles settings with short button data", () => {
    const on = settingsView({ daily: true, wallet: "0x2d66a74b2d1eb69d5A2cEAB92B6Adea2A6C9b998" });
    wellFormed(on);
    expect(on.keyboard?.flat().map((b) => b.callback_data)).toEqual(["d:0", "W:-"]);
    expect(settingsView({ daily: false, wallet: null }).keyboard?.flat().map((b) => b.callback_data)).toEqual(["d:1", "W"]);
  });

  it("writes sale alerts, the end of a watch and the daily digest", () => {
    const r = row(summary(), { protocol: "uniswap-cca" });
    for (const e of ["open", "ending", "ended-ok", "ended-miss", "claim", "pool"])
      wellFormed(saleAlert(r, e, { raised: "300000000000000000", target: "500000000000000000", endBlock: "26700000" }, { web: "http://localhost:4600" }));
    expect(saleAlert(r, "ended-miss", { raised: "3", target: null, endBlock: "1" }, { web: "x" }).text).toContain("take back 100% of their ETH");
    expect(watchEnded(r, 24).text).toContain("after 24 hours");
    expect(watchEnded(r, 168).text).toContain("after 7 days");
    const d = digest([row(summary()), row(summary({ sell: { state: "revert", step: "sell", reason: "x" } }), { id: "2-2" }), row(null, { token: null, id: "3-3" })], {
      date: "19 Dec 2026",
      now: NOW,
    });
    wellFormed(d);
    expect(d.text).toMatch(/New pools and sales +3\n/);
    expect(d.text).toMatch(/Sold back in the test +1\n/);
    expect(d.text).toMatch(/Reverts or no tokens +1\n/);
  });

  it("fits a card under Telegram's 1,024-character caption limit", () => {
    const m = card(row(summary()), pin, { web: "http://localhost:4600", watching: false, now: NOW });
    expect(visibleLength(m.text)).toBeLessThan(1000);
    expect(visibleLength("<b>a &amp; b</b>")).toBe(5);
  });
});

describe("launch questions", () => {
  it("asks an instant launch step by step and ends with a filled-in link", () => {
    let w = startWizard("instant");
    wellFormed(prompt(w));
    expect(answer(w, "").error).toBeTruthy();
    w = answer(w, "Basalt").w;
    expect(answer(w, "two words").error).toContain("letters or digits");
    w = answer(w, "bslt").w;
    w = answer(w, "skip").w;
    expect(answer(w, "http://x.com").error).toContain("https");
    w = answer(w, "https://basalt.xyz").w;
    w = answer(w, "@basalt_xyz").w;
    expect(done(w)).toBe(true);
    expect(launchUrl(w, "https://hextrace.tech")).toBe(
      "https://hextrace.tech/launchpad/new/instant?name=Basalt&symbol=BSLT&website=https%3A%2F%2Fbasalt.xyz&x=basalt_xyz",
    );
    wellFormed(wizardSummary(w, "https://hextrace.tech"));
    wellFormed(wizardSummary(w, "http://192.168.100.8:4600"));
  });

  it("takes the sale times from buttons and fills the defaults", () => {
    let w = startWizard("sale");
    for (const a of ["Basalt", "BSLT", "skip", "skip", "skip", "skip"]) w = answer(w, a).w;
    expect(prompt(w).keyboard?.[0].map((b) => b.callback_data)).toEqual(["lw:t:10", "lw:t:60", "lw:t:360", "lw:t:1440"]);
    expect(answer(w, "10").error).toContain("buttons");
    w = choose(w, "start", "10");
    w = choose(w, "duration", "60");
    w = answer(w, "skip").w;
    expect(answer(w, "skip").error).toContain("needed");
    w = answer(w, "0,5").w;
    expect(done(w)).toBe(true);
    const url = launchUrl(w, "https://hextrace.tech");
    expect(url).toContain("/launchpad/new/sale?");
    expect(url).toContain("supply=1000000000");
    expect(url).toContain("start=10&dur=60&floor=0.000000001&target=0.5");
  });
});

describe("report sections, sales and bids", () => {
  it("draws every report section", () => {
    const rep = {
      id: 9,
      launch_id: "26651252-251",
      pin_block: 26651273,
      pin_hash: "0x00",
      created_at: "2026-12-17T16:30:00Z",
      read: 18,
      unknown: 3,
      revert: 0,
      report_json: JSON.stringify({
        version: 1,
        chainId: 1,
        pin: { number: "26651273", hash: "0x00", timestamp: "1797000000" },
        facts: {
          "sell.n+0": {
            state: "read",
            value: { lossBps: 199, ethIn: "50000000000000000", ethBack: "49000000000000000", tokensReceived: "1000000000000000000000", otherRecipients: [] },
          },
          "pool.state": { state: "read", value: { activeLiquidity: "123", lpFeeNow: 3000 } },
          "buyers.first3": {
            state: "read",
            value: { blocks: ["1", "3"], wallets: [{ wallet: TOKEN, block: "1", amount: "1", shareBps: 120, txs: 2 }], totalShareBps: 120, complete: true },
          },
          "hook.address": { state: "read", value: "0x0000000000000000000000000000000000000000" },
          "token.name": { state: "read", value: "halv" },
          "token.decimals": { state: "read", value: 18 },
          "token.totalSupply": { state: "read", value: "1000000000000000000000000000" },
          "funding.trail": {
            state: "read",
            value: { creator: TOKEN, hops: [{ address: TOKEN, fundedBy: TOKEN, value: "1000000000000000000", label: "Bybit", kind: "exchange" }], stoppedAt: "Bybit", reason: "named" },
          },
        },
      }),
    };
    for (const k of SECTIONS.map((x) => x.key)) {
      const m = sectionView(k, row(summary()), rep, [rep], "http://192.168.100.8:4600");
      wellFormed(m);
      expect(m.keyboard?.at(-1)?.[0]).toEqual({ text: "⬅️ Back to the card", callback_data: "c:26651252-251" });
    }
    expect(sectionView("k", row(summary()), rep, [rep], "x").text).toContain("No hook");
    expect(sectionView("b", row(summary()), rep, [rep], "x").text).toContain("1.20%");
    expect(sectionView("f", row(summary()), rep, [rep], "x").text).toContain("<b>Bybit</b>");
  });

  it("lists sales and a wallet's bids", () => {
    const sale = {
      auction: TOKEN,
      token: TOKEN,
      name: "Basalt",
      symbol: "BSLT",
      startBlock: "100",
      endBlock: "400",
      target: "500000000000000000",
      raised: "250000000000000000",
      graduated: false,
      migrated: false,
    };
    const list = salesView([sale], 200n, "http://192.168.100.8:4600");
    wellFormed(list);
    expect(list.text).toContain("live · ends in 40 min");
    wellFormed(saleView(sale, 200n, "https://hextrace.tech", "1-1"));
    wellFormed(salesView([], 0n, "x"));
    wellFormed(salesView(null, 0n, "x"));
    const bids = bidsView(
      TOKEN,
      [{ auction: TOKEN, symbol: "BSLT", id: "3", amount: "100000000000000000", phase: "missed", exited: false, claimed: false, tokens: "0", refund: null }],
      "http://192.168.100.8:4600",
    );
    wellFormed(bids);
    expect(bids.text).toContain("take your ETH back");
  });
});

describe("sale phases", () => {
  const s = (over: Partial<SaleState>): SaleState => ({
    head: "100",
    startBlock: "110",
    endBlock: "400",
    claimBlock: "405",
    raised: "0",
    target: "5",
    graduated: false,
    migrated: false,
    ...over,
  });

  it("follows a sale from open to its pool", () => {
    expect(salePhases(s({}))).toEqual([]);
    expect(salePhases(s({ head: "120" }))).toEqual(["open"]);
    expect(salePhases(s({ head: "360" }))).toEqual(["open", "ending"]);
    expect(salePhases(s({ head: "400", graduated: true }))).toEqual(["open", "ended-ok"]);
    expect(salePhases(s({ head: "406", graduated: true, migrated: true }))).toEqual(["open", "ended-ok", "claim", "pool"]);
    expect(salePhases(s({ head: "500" }))).toEqual(["open", "ended-miss"]);
  });

  it("announces each phase once, and nothing that was already true when the watch began", () => {
    const first = newPhases(s({ head: "200" }), new Set(), true);
    expect(first).toEqual({ announce: [], record: ["open"] });
    const later = newPhases(s({ head: "401", graduated: true }), new Set(["open"]), false);
    expect(later).toEqual({ announce: ["ended-ok"], record: ["ended-ok"] });
    expect(newPhases(s({ head: "402", graduated: true }), new Set(["open", "ended-ok"]), false).announce).toEqual([]);
  });
});
