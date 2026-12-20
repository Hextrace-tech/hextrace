import { DEFAULT_RPCS } from "./addresses.ts";

/** A JSON-RPC error the node returned on purpose (e.g. an eth_call revert). Not retried on another node. */
export class RpcError extends Error {
  code: number;
  data?: unknown;
  source: string;
  constructor(code: number, message: string, source: string, data?: unknown) {
    super(message);
    this.code = code;
    this.data = data;
    this.source = source;
  }
}

/** Every node failed or refused the method. Callers turn this into an `unknown` fact. */
export class RpcUnavailable extends Error {
  attempts: string[];
  constructor(method: string, attempts: string[]) {
    super(`${method}: no RPC could answer (${attempts.join("; ")})`);
    this.attempts = attempts;
  }
}

type Options = { timeoutMs?: number; concurrency?: number; fetchImpl?: typeof fetch; minGapMs?: number; backoffMs?: number[] };

// Codes that say "this node cannot do it", so the next node is tried:
// method missing or not allowed, rate limited, state or block not available on this node.
const RETRYABLE = new Set([-32601, -32600, -32005, -32004, -32002, 429]);
const RETRYABLE_TEXT = /not (found|available|supported|allowed|whitelisted)|rate limit|limit exceeded|too many|missing trie|header not found|unknown block|pruned|archive|timeout|temporar/i;
// "This node cannot serve this kind of request at all" (method missing, or a range cap smaller than ours):
// the node is skipped for this method from then on.
const NODE_CANNOT =
  /not (found|available|supported|allowed|whitelisted)|block range|blocks range|limited to|range (is )?too|ranges over|exceeds? (the )?max|query returned more than|not supported on free/i;
// The node's own quota is used up (per day or per plan): skip that node entirely for a while.
const QUOTA = /usage limit|quota|upgrade|daily limit|exceeded your|capacity/i;
const COOLDOWN_MS = 10 * 60_000;
/** Waits between rounds when every node failed for a passing reason. */
const BACKOFF_MS = [2_000, 5_000, 12_000];

export function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/**
 * Talks to several public Ethereum RPCs. Requests rotate across nodes; a node that cannot serve a request
 * (down, rate limited, method missing, state pruned) is skipped and the next one is asked.
 */
export class RpcPool {
  readonly urls: string[];
  private next = 0;
  private active = 0;
  private queue: (() => void)[] = [];
  private noMethod = new Map<string, Set<string>>();
  private timeoutMs: number;
  private concurrency: number;
  private fetchImpl: typeof fetch;
  private id = 1;
  private lastAt = new Map<string, number>();
  private coolUntil = new Map<string, number>();
  private minGapMs: number;
  private backoffMs: number[];

  constructor(urls?: string[], opts: Options = {}) {
    const env = typeof process !== "undefined" ? process.env.HEXTRACE_RPCS : undefined;
    this.urls = urls ?? (env ? env.split(",").map((s) => s.trim()).filter(Boolean) : DEFAULT_RPCS);
    if (!this.urls.length) throw new Error("RpcPool needs at least one URL");
    this.timeoutMs = opts.timeoutMs ?? 15_000;
    this.concurrency = opts.concurrency ?? 2;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.minGapMs = opts.minGapMs ?? 250;
    this.backoffMs = opts.backoffMs ?? BACKOFF_MS;
  }

  private async slot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.concurrency) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }

  /** Waits so that one host gets at most one request every `minGapMs`. Public nodes ban bursts. */
  private async pace(host: string) {
    const now = Date.now();
    const at = Math.max(now, (this.lastAt.get(host) ?? 0) + this.minGapMs);
    this.lastAt.set(host, at);
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  }

  /**
   * Calls `method` and returns the result plus the host that answered.
   * `kind` narrows what "this node cannot" is remembered for: eth_getLogs passes its block range, so a node
   * that refuses 100-block ranges is still asked for 50-block ones.
   * When every node fails for a passing reason (rate limit, timeout), it waits and tries again, up to 3 rounds.
   */
  async call<T = unknown>(method: string, params: unknown[], kind = method): Promise<{ result: T; source: string }> {
    const attempts: string[] = [];
    for (let round = 0; round < this.backoffMs.length + 1; round++) {
      if (round > 0) await new Promise((r) => setTimeout(r, this.backoffMs[round - 1]));
      const r = await this.slot(() => this.tryAll<T>(method, params, kind, attempts));
      if (r.ok) return r.value;
      if (!r.passing) break; // every node said it can never do this: waiting will not help
    }
    throw new RpcUnavailable(method, attempts.slice(-this.urls.length));
  }

  private async tryAll<T>(method: string, params: unknown[], kind: string, attempts: string[]) {
    const start = this.next++ % this.urls.length;
    let passing = false;
    for (let k = 0; k < this.urls.length; k++) {
      const url = this.urls[(start + k) % this.urls.length];
      const host = hostOf(url);
      if (this.noMethod.get(kind)?.has(url)) continue;
      if ((this.coolUntil.get(url) ?? 0) > Date.now()) continue;
      try {
        await this.pace(host);
        const result = await this.once<T>(url, method, params);
        return { ok: true as const, value: { result, source: host } };
      } catch (e) {
        if (e instanceof RpcError) {
          if (QUOTA.test(e.message)) {
            this.coolUntil.set(url, Date.now() + COOLDOWN_MS);
            passing = true;
            attempts.push(`${host}: quota used up, resting 10 min`);
            continue;
          }
          const cannot = e.code === -32601 || NODE_CANNOT.test(e.message);
          // An internal error or an error with no message at all is the node's problem, not the call's.
          const nodeFault = e.code === -32603 || e.message.trim() === "";
          const retry = cannot || nodeFault || RETRYABLE.has(e.code) || RETRYABLE_TEXT.test(e.message);
          if (!retry) throw e;
          if (cannot) {
            if (!this.noMethod.has(kind)) this.noMethod.set(kind, new Set());
            this.noMethod.get(kind)!.add(url);
          } else passing = true;
          attempts.push(`${host}: ${e.message}`);
        } else {
          passing = true;
          attempts.push(`${host}: ${(e as Error).message}`);
        }
      }
    }
    return { ok: false as const, passing };
  }

  private async once<T>(url: string, method: string, params: unknown[]): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: this.id++, method, params }),
        signal: ctrl.signal,
      });
      const text = await res.text();
      let body: { result?: T; error?: { code: number; message: string; data?: unknown } } | null = null;
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
      // Some nodes answer refusals with HTTP 400/403 and a JSON error that says why; read it either way.
      if (body?.error) throw new RpcError(body.error.code, body.error.message, hostOf(url), body.error.data);
      if (res.status === 429) throw new RpcError(429, "rate limited (HTTP 429)", hostOf(url));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!body) throw new Error(`not JSON: ${text.slice(0, 60)}`);
      if (!("result" in body)) throw new Error("no result field");
      return body.result as T;
    } catch (e) {
      if ((e as Error).name === "AbortError") throw new Error("timeout");
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
}

export const hex = (n: bigint | number) => `0x${n.toString(16)}`;

/** Log filter as eth_getLogs takes it, without the block range. */
export type LogFilter = { address: string | string[]; topics: (string | string[] | null)[] };

/**
 * eth_getLogs over any block range. Free nodes cap the range (dRPC 100 blocks, 1RPC 50), so the range is cut into
 * chunks; when no node accepts a chunk size, the next smaller size is tried.
 */
export async function getLogs<L>(rpc: RpcPool, filter: LogFilter, from: bigint, to: bigint, sizes: bigint[] = [100n, 50n, 10n]): Promise<L[]> {
  const out: L[] = [];
  let i = 0;
  let a = from;
  while (a <= to) {
    const size = sizes[i];
    const b = a + size - 1n < to ? a + size - 1n : to;
    try {
      const { result } = await rpc.call<L[]>("eth_getLogs", [{ ...filter, fromBlock: hex(a), toBlock: hex(b) }], `eth_getLogs:${size}`);
      out.push(...result);
      a = b + 1n;
    } catch (e) {
      if (e instanceof RpcUnavailable && i < sizes.length - 1) {
        i++;
        continue;
      }
      throw e;
    }
  }
  return out;
}
