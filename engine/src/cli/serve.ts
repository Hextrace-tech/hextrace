// npm run serve
// Runs HEXTRACE on this computer: the indexer (follows new blocks), the API on port 4700, and the Telegram bot
// when TELEGRAM_BOT_TOKEN is set. Settings come from engine/.env. Stop with Ctrl+C.
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { startApi } from "../api.ts";
import { Etherscan } from "../funding.ts";
import { Indexer } from "../indexer.ts";
import { LaunchpadIndex } from "../lpindex.ts";
import { RpcPool, hostOf } from "../rpc.ts";
import { Store } from "../store.ts";
import { TelegramBot } from "../telegram.ts";

const here = dirname(fileURLToPath(import.meta.url));
const env = process.env;
const port = Number(env.HEXTRACE_PORT ?? 4700);
const dbPath = env.HEXTRACE_DB ?? join(here, "..", "..", "data", "hextrace.db");
const webUrl = env.HEXTRACE_WEB_URL ?? "http://localhost:4600";
const time = () => new Date().toLocaleTimeString("en-GB");
const log = (l: string) => console.log(`${time()}  ${l}`);

const rpc = new RpcPool();
const store = new Store(dbPath);
const etherscan = env.ETHERSCAN_API_KEY ? new Etherscan(env.ETHERSCAN_API_KEY) : null;

let bot: TelegramBot | null = null;
const indexer = new Indexer(rpc, store, {
  etherscan,
  log,
  onChanges: async (id, lines) => {
    const sent = (await bot?.notify(id, lines)) ?? false;
    log(`changes on ${id}${sent ? "" : " (held: one message per hour)"}: ${lines.join(" | ")}`);
    return sent;
  },
});

if (env.TELEGRAM_BOT_TOKEN) {
  bot = new TelegramBot(
    env.TELEGRAM_BOT_TOKEN,
    store,
    async (q) => {
      const known = store.find(q).map((r) => r.id);
      if (known.length || !/^0x[0-9a-fA-F]{64}$/.test(q)) return known;
      return indexer.addFromTx(q as `0x${string}`);
    },
    (id) => indexer.bump(id),
    webUrl,
    log,
    // The bot reads card images and the launchpad API from the web app (HEXTRACE_WEB_INTERNAL when it differs).
    { head: () => indexer.head, webInternal: env.HEXTRACE_WEB_INTERNAL },
  );
  bot.start().catch((e) => {
    log(`telegram: could not start (${(e as Error).message}); the rest keeps running`);
    bot = null;
  });
}

// HEXTRACE Launch logs, read as the blocks arrive (and once from the deploy block) for the website and the bot.
const lp = new LaunchpadIndex(store, rpc, log);
const lpTimer = setInterval(() => void lp.tick(indexer.head), 12_000);

const server = startApi(port, store, indexer, rpc, {
  get telegram() {
    return { enabled: !!bot, username: bot?.username ?? null };
  },
  etherscan: !!etherscan,
}, lp);
indexer.start();

log(`HEXTRACE engine running`);
log(`  API        http://localhost:${port}/api/status`);
log(`  RPCs       ${rpc.urls.map(hostOf).join(", ")}`);
log(`  Etherscan  ${etherscan ? "on" : "off (add ETHERSCAN_API_KEY to .env for the funding trail)"}`);
log(`  Telegram   ${env.TELEGRAM_BOT_TOKEN ? "starting" : "off (add TELEGRAM_BOT_TOKEN to .env)"}`);
log(`  Database   ${dbPath}`);

const shutdown = () => {
  log("stopping");
  indexer.stop();
  clearInterval(lpTimer);
  bot?.stop();
  server.close();
  store.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
