import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import type { Hex } from "viem";
import type { Indexer } from "./indexer.ts";
import type { LaunchpadIndex } from "./lpindex.ts";
import { type RpcPool, hostOf } from "./rpc.ts";
import type { LaunchRow, Store } from "./store.ts";
import { toJson } from "./types.ts";

type Extra = { telegram: { enabled: boolean; username: string | null }; etherscan: boolean };

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "cache-control": "no-store",
  });
  res.end(toJson(body, 0));
};

/** A list row as the web shows it: the launch and the short summary of its latest report. */
export const rowOut = (r: LaunchRow) => ({
  id: r.id,
  block: r.block,
  tx: r.tx,
  protocol: r.protocol,
  token: r.token,
  quote: r.quote,
  pool: r.pool,
  poolId: r.pool_id,
  symbol: r.symbol,
  firstSeen: r.first_seen,
  checks: r.checks,
  reportBlock: r.report_block,
  nextCheckBlock: r.next_check_block,
  tally: r.read === null ? null : { read: r.read, unknown: r.unknown, revert: r.revert },
  summary: r.summary_json ? JSON.parse(r.summary_json) : null,
});

const isTx = (q: string) => /^0x[0-9a-fA-F]{64}$/.test(q);
const isAddress = (q: string) => /^0x[0-9a-fA-F]{40}$/.test(q);

/**
 * Read-only HTTP API on localhost. It never takes keys or user data; /api/find with an unknown transaction hash
 * reads that transaction from the chain and reports on any launch in it.
 */
export function startApi(port: number, store: Store, indexer: Indexer, rpc: RpcPool, extra: Extra, lp?: LaunchpadIndex) {
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (req.method === "OPTIONS") return send(res, 204, null);
      if (req.method !== "GET") return send(res, 405, { error: "read-only API" });
      const url = new URL(req.url ?? "/", "http://localhost");
      const path = url.pathname.replace(/\/+$/, "");

      if (path === "/api/status")
        return send(res, 200, {
          indexer: indexer.status(),
          counts: store.counts(),
          rpcs: rpc.urls.map(hostOf),
          telegram: extra.telegram,
          etherscan: extra.etherscan,
        });

      if (path === "/api/launches") {
        const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 50)));
        const before = url.searchParams.get("before");
        const head = indexer.head !== undefined ? Number(indexer.head) : null;
        return send(res, 200, {
          launches: store.list(limit, before ? Number(before) : undefined).map(rowOut),
          head: head?.toString() ?? null,
          // 300 blocks ≈ 1 hour, 7200 ≈ 24 hours.
          recent: head === null ? null : { hour: store.countSince(head - 300), day: store.countSince(head - 7200) },
        });
      }

      const m = /^\/api\/launch\/(\d+-\d+)$/.exec(path);
      if (m) {
        const row = store.get(m[1]);
        if (!row) return send(res, 404, { error: "unknown launch" });
        const reports = store.reports(row.id);
        return send(res, 200, {
          launch: rowOut(row),
          report: reports[0] ? JSON.parse(reports[0].report_json) : null,
          previous: reports[1] ? JSON.parse(reports[1].report_json) : null,
          history: reports.map((r) => ({ pinBlock: r.pin_block, pinHash: r.pin_hash, createdAt: r.created_at, read: r.read, unknown: r.unknown, revert: r.revert })),
          watchers: store.watchers(row.id).length,
        });
      }

      // HEXTRACE Launch logs from the engine's own index (free RPCs no longer serve old ranges).
      // ?address=…&t0=…&t1=…&t2=…&t3=…&from=… → { upTo, logs }; 404 when that contract is not indexed.
      if (path === "/api/logs") {
        const address = url.searchParams.get("address") ?? "";
        if (!lp || !/^0x[0-9a-fA-F]{40}$/.test(address) || !lp.covers(address)) return send(res, 404, { error: "not indexed" });
        const topic = (k: string) => {
          const v = url.searchParams.get(k);
          return v && /^0x[0-9a-fA-F]{64}$/.test(v) ? v : null;
        };
        const from = /^\d+$/.test(url.searchParams.get("from") ?? "") ? BigInt(url.searchParams.get("from")!) : 0n;
        return send(res, 200, { upTo: lp.upTo.toString(), logs: lp.logs(address, [topic("t0"), topic("t1"), topic("t2"), topic("t3")], from) });
      }

      if (path === "/api/find") {
        const q = (url.searchParams.get("q") ?? "").trim();
        if (!isTx(q) && !isAddress(q)) return send(res, 400, { error: "Paste a transaction hash, pool ID, token or pool address." });
        let ids = store.find(q).map((r) => r.id);
        // A launch tx we have not seen yet (older than the backfill, or just mined): read it now.
        if (!ids.length && isTx(q)) ids = await indexer.addFromTx(q as Hex);
        return send(res, 200, { ids });
      }

      return send(res, 404, { error: "not found" });
    } catch (e) {
      return send(res, 500, { error: (e as Error).message.slice(0, 200) });
    }
  });
  // Localhost only: phones and other devices reach it through the web app, never directly.
  server.listen(port, "127.0.0.1");
  return server;
}
