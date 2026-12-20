import { isCritical } from "./diff.ts";
import { newPhases, type SaleState } from "./sale.ts";
import type { LaunchRow, Store } from "./store.ts";
import { type SectionKey, SECTIONS, sectionView } from "./tgdetail.ts";
import { type Mode, type Wizard, answer as wizardAnswer, choose, done, prompt, startWizard, summary } from "./tgwizard.ts";
import {
  type BidItem,
  type SaleItem,
  bidsView,
  saleView,
  salesView,
  type MineItem,
  type Msg,
  MENU,
  alert,
  askWallet,
  card,
  digest,
  esc,
  feesAlert,
  groupWelcome,
  help,
  latestView,
  launchMenu,
  listView,
  mineView,
  saleAlert,
  settingsView,
  visibleLength,
  watchEnded,
  welcome,
} from "./tgcard.ts";

type Chat = { id: number; type?: string };
type InMsg = { chat: Chat; text?: string; message_id: number; photo?: unknown[] };
type Update = {
  update_id: number;
  message?: InMsg;
  callback_query?: { id: string; data?: string; message?: InMsg };
};

// What a pasted message can be: a token or pool address, a v4 pool id or tx hash, or a HEXTRACE launch id.
const LOOKUP = /^(0x[0-9a-fA-F]{40}|0x[0-9a-fA-F]{64}|\d+-\d+)$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HOUR = 3_600_000;
/** A watch ends on its own after this long (a sale: long enough to see it settle). */
const WATCH_HOURS = { launch: 24, sale: 24 * 7 };
/** New fees of at least this much (wei) are worth a message: 0.001 ETH. */
const FEE_STEP = 10n ** 15n;

export type BotOptions = {
  /** The current chain head, for the daily digest (the indexer knows it). */
  head: () => bigint | undefined;
  /** Where the bot reads the web app's own API and card images; the public web address by default. */
  webInternal?: string;
};

/**
 * The HEXTRACE Telegram bot, on the plain Bot API (long polling, no library).
 * Private chats get the full menu: launch, check, latest, watchlist, my launches, settings. In groups it answers
 * /scan, /latest, /watch and /launch (and pasted addresses when an admin turned privacy mode off).
 * It writes on its own only when something important changes, a watched sale changes phase, new fees are ready to
 * claim, or the daily digest is due; every message names its block. It never asks for keys and never trades.
 */
export class TelegramBot {
  username: string | null = null;
  private offset = 0;
  private running = false;
  private timers: ReturnType<typeof setInterval>[] = [];
  private base: string;
  private store: Store;
  private resolve: (q: string) => Promise<string[]>;
  private onWatch: (id: string) => void;
  private webUrl: string;
  private webInternal: string;
  private head: () => bigint | undefined;
  private log: (l: string) => void;
  /** Launch questions in progress, per private chat (kept in memory; a restart only asks to start again). */
  private wizards = new Map<string, Wizard>();

  constructor(
    token: string,
    store: Store,
    resolve: (q: string) => Promise<string[]>,
    onWatch: (id: string) => void,
    webUrl: string,
    log: (l: string) => void = console.log,
    opts: BotOptions = { head: () => undefined },
  ) {
    this.base = `https://api.telegram.org/bot${token}`;
    this.store = store;
    this.resolve = resolve;
    this.onWatch = onWatch;
    this.webUrl = webUrl.replace(/\/+$/, "");
    this.webInternal = (opts.webInternal ?? webUrl).replace(/\/+$/, "");
    this.head = opts.head;
    this.log = log;
  }

  // ---------- Telegram API ----------

  private async api<T>(method: string, body: Record<string, unknown> | FormData): Promise<T> {
    const form = body instanceof FormData;
    const res = await fetch(`${this.base}/${method}`, {
      method: "POST",
      ...(form ? {} : { headers: { "content-type": "application/json" } }),
      body: form ? body : JSON.stringify(body),
    });
    const j = (await res.json()) as { ok: boolean; result: T; description?: string };
    if (!j.ok) throw new Error(j.description ?? `Telegram ${method} failed`);
    return j.result;
  }

  private markup(m: Msg) {
    return m.keyboard?.length ? { reply_markup: { inline_keyboard: m.keyboard } } : {};
  }

  send(chatId: string, m: Msg | string) {
    const msg = typeof m === "string" ? { text: m } : m;
    return this.api("sendMessage", { chat_id: chatId, text: msg.text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...this.markup(msg) });
  }

  /** The launch's proof card as a PNG, from the web app; null when the web app or the report is not there. */
  private async cardImage(id: string): Promise<Blob | null> {
    try {
      const res = await fetch(`${this.webInternal}/launch/${id}/card.png`, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return null;
      return await res.blob();
    } catch {
      return null;
    }
  }

  /** A card as a photo with the facts as its caption; plain text when there is no image or the text is too long. */
  private async sendCard(chatId: string, id: string, m: Msg) {
    const img = visibleLength(m.text) <= 1000 ? await this.cardImage(id) : null;
    if (!img) return this.send(chatId, m);
    const f = new FormData();
    f.set("chat_id", chatId);
    f.set("photo", img, `hextrace-${id}.png`);
    f.set("caption", m.text);
    f.set("parse_mode", "HTML");
    if (m.keyboard?.length) f.set("reply_markup", JSON.stringify({ inline_keyboard: m.keyboard }));
    return this.api("sendPhoto", f);
  }

  /** Replaces a message in place after a button tap: the text, or the caption (and the picture) of a photo card. */
  private async edit(chatId: string, msg: InMsg, m: Msg, freshImageOf?: string) {
    try {
      if (!msg.photo) {
        await this.api("editMessageText", { chat_id: chatId, message_id: msg.message_id, text: m.text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...this.markup(m) });
        return;
      }
      const img = freshImageOf ? await this.cardImage(freshImageOf) : null;
      if (img && visibleLength(m.text) <= 1000) {
        const f = new FormData();
        f.set("chat_id", chatId);
        f.set("message_id", String(msg.message_id));
        f.set("media", JSON.stringify({ type: "photo", media: "attach://card", caption: m.text, parse_mode: "HTML" }));
        f.set("card", img, "card.png");
        if (m.keyboard?.length) f.set("reply_markup", JSON.stringify({ inline_keyboard: m.keyboard }));
        await this.api("editMessageMedia", f);
      } else {
        await this.api("editMessageCaption", { chat_id: chatId, message_id: msg.message_id, caption: m.text, parse_mode: "HTML", ...this.markup(m) });
      }
    } catch (e) {
      // Telegram refuses an edit that changes nothing; that is fine.
      if (!/not modified/i.test((e as Error).message)) throw e;
    }
  }

  // ---------- life cycle ----------

  async start() {
    const me = await this.api<{ username: string }>("getMe", {});
    this.username = me.username;
    this.running = true;
    await this.api("setMyCommands", {
      commands: [
        { command: "menu", description: "Main menu" },
        { command: "launch", description: "Launch a token (instant or fair launch)" },
        { command: "scan", description: "Facts for a token, pool or launch tx" },
        { command: "latest", description: "The newest launches on Ethereum" },
        { command: "sales", description: "Live HEXTRACE Launch sales" },
        { command: "list", description: "Your watchlist" },
        { command: "mine", description: "Your HEXTRACE Launch tokens and fees" },
        { command: "bids", description: "Your bids in HEXTRACE Launch sales" },
        { command: "daily", description: "Daily digest on or off" },
        { command: "help", description: "Commands and alerts" },
      ],
    }).catch((e) => this.log(`telegram: setMyCommands failed (${(e as Error).message})`));
    this.log(`telegram: @${me.username} is listening`);
    void this.loop();
    // Background jobs, each guarded so a slow one never runs twice at once.
    this.every(60_000, () => this.salePhases());
    this.every(10 * 60_000, () => this.expire());
    this.every(30 * 60_000, () => this.fees());
    this.every(5 * 60_000, () => this.daily());
  }

  stop() {
    this.running = false;
    for (const t of this.timers) clearInterval(t);
  }

  private every(ms: number, job: () => Promise<void>) {
    let busy = false;
    this.timers.push(
      setInterval(async () => {
        if (busy || !this.running) return;
        busy = true;
        try {
          await job();
        } catch (e) {
          this.log(`telegram: ${(e as Error).message}`);
        } finally {
          busy = false;
        }
      }, ms),
    );
  }

  private async loop() {
    while (this.running) {
      try {
        const updates = await this.api<Update[]>("getUpdates", { offset: this.offset, timeout: 25, allowed_updates: ["message", "callback_query"] });
        for (const u of updates) {
          this.offset = u.update_id + 1;
          try {
            if (u.message?.text) await this.handle(u.message);
            else if (u.callback_query) await this.tap(u.callback_query);
          } catch (e) {
            this.log(`telegram: ${(e as Error).message}`);
          }
        }
      } catch (e) {
        this.log(`telegram: ${(e as Error).message}`);
        await new Promise((r) => setTimeout(r, 5_000));
      }
    }
  }

  // ---------- views ----------

  private cardFor(chat: string, id: string, top?: string): Msg | null {
    const row = this.store.get(id);
    if (!row) return null;
    return card(row, this.store.latestReport(id), { web: this.webUrl, watching: this.store.watchesOf(chat).includes(id), top });
  }

  private listFor(chat: string) {
    const rows = this.store.watchesOf(chat).flatMap((id) => this.store.get(id) ?? []);
    return listView(rows);
  }

  private latest() {
    return latestView(this.store.list(40).filter((r) => r.token && r.summary_json).slice(0, 9));
  }

  private settings(chat: string) {
    const c = this.store.chat(chat);
    return settingsView({ daily: !!c?.daily, wallet: c?.wallet ?? null });
  }

  private async mineItems(wallet: string): Promise<MineItem[] | null> {
    try {
      const res = await fetch(`${this.webInternal}/api/bot/mine?owner=${wallet}`, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) return null;
      return ((await res.json()) as { launches: MineItem[] }).launches;
    } catch {
      return null;
    }
  }

  private async getJson<T>(path: string, timeoutMs = 60_000): Promise<T | null> {
    try {
      const res = await fetch(`${this.webInternal}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
      return res.ok ? ((await res.json()) as T) : null;
    } catch {
      return null;
    }
  }

  private async sales(chat: string) {
    const r = await this.getJson<{ head: string; sales: SaleItem[] }>("/api/bot/sales");
    return this.send(chat, salesView(r?.sales ?? null, BigInt(r?.head ?? 0), this.webUrl));
  }

  private async bids(chat: string) {
    const wallet = this.store.chat(chat)?.wallet;
    if (!wallet) return this.send(chat, askWallet());
    const r = await this.getJson<{ bids: BidItem[] }>(`/api/bot/bids?owner=${wallet}`);
    return this.send(chat, bidsView(wallet, r?.bids ?? null, this.webUrl));
  }

  /** The next launch question, or the summary with the link once every answer is in. */
  private wizardNext(chat: string, w: Wizard) {
    if (done(w)) {
      this.wizards.delete(chat);
      return this.send(chat, summary(w, this.webUrl));
    }
    this.wizards.set(chat, w);
    return this.send(chat, prompt(w));
  }

  private async mine(chat: string) {
    const wallet = this.store.chat(chat)?.wallet;
    if (!wallet) return this.send(chat, askWallet());
    return this.send(chat, mineView(wallet, await this.mineItems(wallet), this.webUrl));
  }

  // ---------- messages ----------

  private async handle(m: InMsg) {
    const chat = String(m.chat.id);
    const kind = m.chat.type ?? "private";
    const group = kind !== "private";
    const text = (m.text ?? "").trim();
    this.store.touchChat(chat, kind);
    const [cmd, ...rest] = text.split(/\s+/);
    const name = cmd.split("@")[0].toLowerCase();
    const arg = rest.join(" ");
    // Only the command (never a wallet or other words) and the last digits of the chat id are logged.
    this.log(`telegram: ${name.startsWith("/") ? name : LOOKUP.test(text) ? "paste" : "text"} from ${group ? "group" : "chat"} …${chat.slice(-4)}`);

    // An open launch question takes plain text (and /skip, /cancel) before anything else.
    const w = group ? undefined : this.wizards.get(chat);
    if (w && (name === "/cancel" || name === "/stop")) {
      this.wizards.delete(chat);
      return this.send(chat, { text: "❌ Launch cancelled. Nothing was saved.", keyboard: MENU });
    }
    if (w && (!name.startsWith("/") || name === "/skip")) {
      const r = wizardAnswer(w, text);
      if (r.error) return this.send(chat, `🤔 ${r.error}`);
      return this.wizardNext(chat, r.w);
    }

    if (name === "/start" && arg) return this.watch(chat, arg);
    if (name === "/start" || name === "/menu") return this.send(chat, group ? groupWelcome(this.username) : welcome(this.webUrl));
    if (name === "/help") return this.send(chat, group ? groupWelcome(this.username) : help());
    if (name === "/launch") return this.send(chat, launchMenu(this.webUrl));
    if (name === "/latest") return this.send(chat, this.latest());
    if (name === "/sales") return this.sales(chat);
    if (name === "/scan" || name === "/check")
      return arg ? this.scan(chat, arg) : this.send(chat, "🔎 Send <code>/scan</code> followed by a token address, a pool ID or the launch tx.");
    if (name === "/watch")
      return arg ? this.watch(chat, arg) : this.send(chat, "🔔 Send <code>/watch</code> followed by a token address, a pool ID or the launch tx.");
    if (name === "/unwatch") {
      if (!arg) return this.send(chat, "🔕 Send <code>/unwatch</code> followed by the launch id from /list.");
      const ok = this.store.unwatch(chat, arg);
      return this.send(chat, ok ? `🔕 Stopped watching <code>${esc(arg)}</code>.` : `🤔 You were not watching <code>${esc(arg)}</code>.`);
    }
    if (name === "/list") return this.send(chat, this.listFor(chat));
    if (name === "/bids") {
      if (group) return this.send(chat, "🔒 That one works in a private chat with me, so your wallet stays out of the group.");
      if (arg) {
        if (!ADDRESS.test(arg)) return this.send(chat, "🤔 That is not a wallet address.");
        this.store.setWallet(chat, arg);
      }
      return this.bids(chat);
    }
    if (name === "/mine" || name === "/daily" || name === "/settings") {
      if (group) return this.send(chat, "🔒 That one works in a private chat with me, so your wallet stays out of the group.");
      if (name === "/settings") return this.send(chat, this.settings(chat));
      if (name === "/daily") {
        const on = !/^(off|0|no|stop)$/i.test(arg);
        this.store.setDaily(chat, on);
        return this.send(chat, on ? "🗞 <b>Daily digest on.</b> One message a day around 08:00 WIB. Send <code>/daily off</code> to stop." : "🗞 Daily digest off.");
      }
      if (arg) {
        if (!ADDRESS.test(arg)) return this.send(chat, "🤔 That is not a wallet address. Send <code>/mine 0x…</code> with the 42-character address.");
        this.store.setWallet(chat, arg);
      }
      return this.mine(chat);
    }
    if (LOOKUP.test(text)) return this.scan(chat, text);
    if (group) return; // In a group, only commands and pasted addresses get an answer.
    return this.send(chat, { text: "🤔 I did not get that. Paste a token address, pool ID or launch tx, or pick from the menu.", keyboard: MENU });
  }

  private async find(q: string) {
    if (/^\d+-\d+$/.test(q)) return this.store.get(q) ? [q] : [];
    return this.resolve(q);
  }

  private notFound(chat: string) {
    return this.send(
      chat,
      "🔍 <b>No launch found for that.</b>\nHEXTRACE knows Uniswap launches it has seen since it started. Paste the token address, the pool ID or the launch transaction.",
    );
  }

  /** A pasted address: the card, as a picture when the web app can draw it, with a Watch button. */
  private async scan(chat: string, q: string) {
    const ids = await this.find(q.trim());
    if (!ids.length) return this.notFound(chat);
    for (const id of ids.slice(0, 3)) {
      const m = this.cardFor(chat, id);
      if (m) await this.sendCard(chat, id, m);
    }
  }

  private async watch(chat: string, q: string) {
    const ids = await this.find(q.trim());
    if (!ids.length) return this.notFound(chat);
    for (const id of ids.slice(0, 3)) {
      this.startWatch(chat, id);
      const sale = this.store.get(id)?.protocol === "uniswap-cca";
      const top = sale
        ? "🔔 <b>Watching this sale.</b> I will message when it opens, is about to end, ends, and when its pool goes live."
        : "🔔 <b>Watching.</b> I will message you when something important changes, at most once an hour.";
      const m = this.cardFor(chat, id, top);
      if (m) await this.sendCard(chat, id, m);
    }
  }

  private startWatch(chat: string, id: string) {
    this.store.watch(chat, id);
    // Changes are measured from the report the watch started on.
    const latest = this.store.latestReport(id);
    if (latest && !this.store.getMeta(`alertbase:${id}`)) this.store.setMeta(`alertbase:${id}`, String(latest.id));
    this.onWatch(id);
  }

  // ---------- buttons ----------

  /**
   * Button taps. Launch cards: "w:<id>" watch, "u:<id>" / "x:<id>" unwatch, "r:<id>" refresh, "c:<id>" card.
   * Menus: "m" menu, "l" watchlist, "h" help, "L" launch, "S" check, "N" latest, "M" my launches, "W" set wallet,
   * "W:-" forget wallet, "G" settings, "d:1" / "d:0" daily digest.
   */
  private async tap(q: NonNullable<Update["callback_query"]>) {
    const msg = q.message;
    const data = q.data ?? "";
    const answer = (text?: string) => this.api("answerCallbackQuery", { callback_query_id: q.id, ...(text ? { text } : {}) });
    if (!msg) return answer();
    const chat = String(msg.chat.id);
    const group = (msg.chat.type ?? "private") !== "private";
    this.store.touchChat(chat, msg.chat.type ?? "private");
    this.log(`telegram: button ${data.split(":")[0]} from ${group ? "group" : "chat"} …${chat.slice(-4)}`);
    const [kind, id] = data.split(":");
    const sym = (x: string) => this.store.get(x)?.symbol ?? "this launch";

    // Report sections: "v:<section>:<id>". A card that is a photo gets the section as a new message.
    if (kind === "v") {
      const [, sec, lid] = data.split(":");
      const row = lid ? this.store.get(lid) : undefined;
      if (!row || !SECTIONS.some((x) => x.key === sec)) return answer("That launch is no longer stored.");
      await answer();
      const m = sectionView(sec as SectionKey, row, this.store.latestReport(lid), this.store.reports(lid), this.webUrl);
      return msg.photo || !/^[🧪🌊👥🪝🪙💸🕘]/u.test(msg.text ?? "") ? this.send(chat, m) : this.edit(chat, msg, m);
    }
    // Launch questions: "lw:i" / "lw:s" start, "lw:k" skip, "lw:x" cancel, "lw:t:<min>" / "lw:d:<min>" sale times.
    if (kind === "lw") {
      if (group) return answer("Open a private chat with me to launch.");
      const [, act, val] = data.split(":");
      await answer();
      if (act === "i" || act === "s") return this.wizardNext(chat, startWizard((act === "i" ? "instant" : "sale") as Mode));
      const w = this.wizards.get(chat);
      if (!w) return this.send(chat, { text: "⏳ That launch was closed. Start again from 🚀 Launch a token.", keyboard: MENU });
      if (act === "x") {
        this.wizards.delete(chat);
        return this.send(chat, { text: "❌ Launch cancelled. Nothing was saved.", keyboard: MENU });
      }
      if (act === "k") {
        const r = wizardAnswer(w, "skip");
        return r.error ? this.send(chat, `🤔 ${r.error}`) : this.wizardNext(chat, r.w);
      }
      if ((act === "t" || act === "d") && val) return this.wizardNext(chat, choose(w, act === "t" ? "start" : "duration", val));
      return;
    }
    // One sale: "s:<auction>".
    if (kind === "s" && id) {
      await answer();
      const r = await this.getJson<{ head: string; sales: SaleItem[] }>("/api/bot/sales");
      const sale = r?.sales.find((x) => x.auction.toLowerCase() === id.toLowerCase());
      if (!sale) return this.send(chat, "⚠️ That sale could not be read right now.");
      const watchId = this.store.find(sale.token).find((x) => x.protocol === "uniswap-cca")?.id ?? null;
      return this.send(chat, saleView(sale, BigInt(r!.head), this.webUrl, watchId));
    }
    if (kind === "X") {
      const n = this.store.unwatchAll(chat);
      await answer(n ? `🗑 Removed ${n} from your watchlist` : "Your watchlist is already empty");
      return this.edit(chat, msg, this.listFor(chat));
    }

    const menus: Record<string, () => Promise<unknown>> = {
      m: () => this.send(chat, group ? groupWelcome(this.username) : welcome(this.webUrl)),
      l: () => this.send(chat, this.listFor(chat)),
      h: () => this.send(chat, group ? groupWelcome(this.username) : help()),
      L: () => this.send(chat, launchMenu(this.webUrl)),
      S: () => this.send(chat, "📥 <b>Paste a token address</b>, a pool ID or the launch transaction, and I will send its facts."),
      N: () => this.send(chat, this.latest()),
      V: () => this.sales(chat),
    };
    if (menus[kind] && id === undefined) {
      await answer();
      return menus[kind]();
    }
    if (kind === "M" || kind === "B" || kind === "W" || kind === "G" || kind === "d") {
      if (group) return answer("Open a private chat with me for this.");
      if (kind === "M") {
        await answer("Reading your launches…");
        return this.mine(chat);
      }
      if (kind === "B") {
        await answer("Reading your bids…");
        return this.bids(chat);
      }
      if (kind === "W") {
        if (id === "-") {
          this.store.setWallet(chat, null);
          await answer("Wallet forgotten");
          return this.edit(chat, msg, this.settings(chat));
        }
        await answer();
        return this.send(chat, askWallet());
      }
      if (kind === "G") {
        await answer();
        return this.send(chat, this.settings(chat));
      }
      this.store.setDaily(chat, id === "1");
      await answer(id === "1" ? "🗞 Daily digest on" : "🗞 Daily digest off");
      return this.edit(chat, msg, this.settings(chat));
    }

    if (!id || !this.store.get(id)) return answer("That launch is no longer stored.");
    if (kind === "c") {
      await answer();
      const m = this.cardFor(chat, id);
      return m ? this.sendCard(chat, id, m) : undefined;
    }
    if (kind === "w") {
      this.startWatch(chat, id);
      await answer(`🔔 Watching $${sym(id)}`);
      const m = this.cardFor(chat, id);
      // A "watch again" note has no card to redraw; answer with a fresh card instead.
      return m && /Stopped watching/.test(msg.text ?? "") ? this.sendCard(chat, id, m) : m ? this.edit(chat, msg, m) : undefined;
    }
    if (kind === "u" || kind === "x") {
      this.store.unwatch(chat, id);
      await answer(`🔕 Stopped watching $${sym(id)}`);
      // "x" comes from the watchlist, which is redrawn; "u" from a card or an alert, where only the button changes.
      if (kind === "x") return this.edit(chat, msg, this.listFor(chat));
      const m = this.cardFor(chat, id);
      return this.api("editMessageReplyMarkup", { chat_id: chat, message_id: msg.message_id, reply_markup: { inline_keyboard: m?.keyboard ?? [] } }).catch(() => undefined);
    }
    if (kind === "r") {
      this.onWatch(id);
      const rep = this.store.latestReport(id);
      await answer(rep ? `🔄 Showing block ${rep.pin_block.toLocaleString("en-US")}. A fresh check is queued.` : "🔄 Still reading. A check is queued.");
      return this.edit(chat, msg, this.cardFor(chat, id)!, id);
    }
    return answer();
  }

  // ---------- messages the bot sends on its own ----------

  /**
   * Changes on a watched launch. At most one message per launch per hour, except the critical ones (the sell starts
   * failing or works again, liquidity at 0, a new owner or new proxy code). Returns true when it went out.
   */
  async notify(id: string, lines: string[]): Promise<boolean> {
    const row = this.store.get(id);
    if (!row) return false;
    const last = this.store.lastAlertAt(id);
    if (!lines.some(isCritical) && last !== undefined && Date.now() - last < HOUR) return false;
    const m = alert(row, lines, { web: this.webUrl });
    let sent = false;
    for (const chat of this.store.watchers(id)) {
      try {
        await this.send(chat, m);
        this.store.logAlert(id, chat, lines.join(" | "));
        sent = true;
      } catch (e) {
        this.log(`telegram: could not message …${chat.slice(-4)}: ${(e as Error).message}`);
      }
    }
    return sent;
  }

  /** Sale phases for every watched CCA sale: open, about to end, ended (target reached or missed), claimable, pool live. */
  private async salePhases() {
    for (const id of this.store.watchedLaunches()) {
      const row = this.store.get(id);
      if (!row || row.protocol !== "uniswap-cca") continue;
      const auction = (JSON.parse(row.launch_json) as { auction?: string }).auction;
      if (!auction) continue;
      let s: SaleState;
      try {
        const res = await fetch(`${this.webInternal}/api/bot/sale?a=${auction}&from=${row.block}`, { signal: AbortSignal.timeout(30_000) });
        if (!res.ok) continue;
        s = (await res.json()) as SaleState;
      } catch {
        continue;
      }
      const seenKey = `saleseen:${id}`;
      const { announce, record } = newPhases(s, this.store.saleEvents(id), !this.store.getMeta(seenKey));
      this.store.setMeta(seenKey, "1");
      for (const p of record) this.store.markSaleEvent(id, p);
      for (const p of announce) {
        const m = saleAlert(row, p, { raised: s.raised, target: s.target, endBlock: s.endBlock }, { web: this.webUrl });
        for (const chat of this.store.watchers(id)) {
          await this.send(chat, m).catch((e) => this.log(`telegram: could not message …${chat.slice(-4)}: ${(e as Error).message}`));
          this.store.logAlert(id, chat, `sale ${p}`);
        }
      }
    }
  }

  /** Ends watches after 24 hours (a sale after 7 days) with a message and a button to keep watching. */
  private async expire() {
    const now = Date.now();
    for (const w of this.store.allWatches()) {
      const row = this.store.get(w.launch_id);
      const hours = row?.protocol === "uniswap-cca" ? WATCH_HOURS.sale : WATCH_HOURS.launch;
      if (now - Date.parse(w.created_at) < hours * HOUR) continue;
      this.store.unwatch(w.chat_id, w.launch_id);
      if (row) await this.send(w.chat_id, watchEnded(row, hours)).catch(() => undefined);
    }
  }

  /** New fees ready to claim, for chats that follow a wallet (checked every 30 minutes). */
  private async fees() {
    for (const c of this.store.walletChats()) {
      const items = await this.mineItems(c.wallet!);
      if (!items) continue;
      const total = items.reduce((t, i) => t + BigInt(i.fees.eth), 0n);
      const seen = c.fees_seen === null ? null : BigInt(c.fees_seen);
      // The first look, and a drop after a claim, only move the mark.
      if (seen !== null && total >= seen + FEE_STEP) await this.send(c.chat_id, feesAlert(c.wallet!, (total - seen).toString(), total.toString(), this.webUrl)).catch(() => undefined);
      if (seen === null || total >= seen + FEE_STEP || total < seen) this.store.setFeesSeen(c.chat_id, total.toString());
    }
  }

  /** The daily digest, once a day from 01:00 UTC (08:00 WIB), to chats that turned it on. */
  private async daily() {
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    if (now.getUTCHours() < 1 || this.store.getMeta("digest_day") === day) return;
    const head = this.head();
    if (head === undefined) return;
    this.store.setMeta("digest_day", day);
    const chats = this.store.dailyChats();
    if (!chats.length) return;
    // 7,200 blocks of 12 seconds = 24 hours.
    const rows: LaunchRow[] = this.store.since(Number(head) - 7200);
    const m = digest(rows, { date: now.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) });
    for (const chat of chats) await this.send(chat, m).catch((e) => this.log(`telegram: digest to …${chat.slice(-4)} failed: ${(e as Error).message}`));
    this.log(`telegram: daily digest sent to ${chats.length} chat${chats.length === 1 ? "" : "s"}`);
  }
}
