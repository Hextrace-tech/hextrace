// eth_getLogs in chunks. Public RPCs cap the block range per call and the number of calls per minute: Elysium's accepts
// ~1,000,000 blocks per call for one contract and rate-limits bursts (error -32017). So: big chunks first (few calls),
// a pause and retry when rate-limited, a smaller chunk only when the range itself is refused, and a memory of what was
// already read so the next read (the home page refreshes every 10 s) only scans the blocks that are new.
import { decodeEventLog, encodeEventTopics, type AbiEvent, type Abi, type Address, type Hex, type PublicClient } from "viem";

type Args = {
  address: Address;
  event: AbiEvent | Abi[number];
  args?: Record<string, unknown>;
  fromBlock: bigint;
  toBlock?: bigint;
};

/** Decoded log. `args` is typed loosely on purpose: callers know the event they asked for. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type LooseLog = { args: any; transactionHash: Hex | null; blockNumber: bigint | null };

const START_SIZE = 1_000_000n;
const MAX_RETRIES = 4;

const limited = (e: unknown) => /rate.?limit|429|-32017|too many/i.test(`${(e as Error)?.message ?? ""} ${(e as { details?: string })?.details ?? ""} ${(e as { code?: number })?.code ?? ""}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What was already read: logs up to a block, per (contract, event, filter, start). Logs only ever get appended. */
const seen = new Map<string, { upTo: bigint; logs: LooseLog[] }>();
/** Calls in flight for the same question share one answer, so several panels asking at once cost one scan. */
const running = new Map<string, Promise<LooseLog[]>>();

export async function getLogsChunked(c: PublicClient, q: Args): Promise<LooseLog[]> {
  const eventName = (q.event as { name?: string }).name ?? "";
  const key = JSON.stringify([q.address.toLowerCase(), eventName, q.args ?? null, String(q.fromBlock), q.toBlock === undefined ? "head" : String(q.toBlock)], (_, v) => (typeof v === "bigint" ? String(v) : v));
  const live = running.get(key);
  if (live) return live;
  const p = scan(c, q, key).finally(() => running.delete(key));
  running.set(key, p);
  return p;
}

/** The HEXTRACE engine's API: through the web app's /hx rewrite in a browser, directly on the server. */
const ENGINE = typeof window === "undefined" ? `${process.env.HEXTRACE_API ?? "http://127.0.0.1:4700"}/api` : "/hx";

/**
 * Logs from the engine's launchpad index. Free RPCs refuse log ranges older than about 10,000 blocks, so history comes
 * from the engine, which records the launchpad's logs as blocks arrive. Returns null when the engine is not running
 * or does not index that contract; the caller then asks the RPC as before.
 */
async function fromEngine(q: Args): Promise<{ logs: LooseLog[]; upTo: bigint } | null> {
  try {
    const ev = q.event as AbiEvent;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const topics = encodeEventTopics({ abi: [ev], eventName: ev.name, args: q.args as any }) as (Hex | Hex[] | null)[];
    const params = new URLSearchParams({ address: q.address, from: String(q.fromBlock) });
    topics.forEach((t, i) => typeof t === "string" && params.set(`t${i}`, t));
    const res = await fetch(`${ENGINE}/logs?${params}`, { cache: "no-store" });
    if (!res.ok) return null;
    const j = (await res.json()) as { upTo: string; logs: { topics: Hex[]; data: Hex; blockNumber: Hex; transactionHash: Hex }[] };
    const logs = j.logs.flatMap((l) => {
      try {
        const d = decodeEventLog({ abi: [ev], data: l.data, topics: l.topics as [Hex, ...Hex[]], strict: false });
        return [{ args: d.args, transactionHash: l.transactionHash, blockNumber: BigInt(l.blockNumber) }];
      } catch {
        return [];
      }
    });
    return { logs, upTo: BigInt(j.upTo) };
  } catch {
    return null;
  }
}

async function scan(c: PublicClient, q: Args, key: string): Promise<LooseLog[]> {
  const to = q.toBlock ?? (await c.getBlockNumber());
  const before = seen.get(key);
  let from = before ? before.upTo + 1n : q.fromBlock;
  const out: LooseLog[] = before ? [...before.logs] : [];
  // First read: the stored history from the engine, then only the newest blocks from the RPC.
  if (!before) {
    const e = await fromEngine(q);
    if (e) {
      out.push(...e.logs.filter((l) => (l.blockNumber ?? 0n) <= to));
      if (e.upTo + 1n > from) from = e.upTo + 1n;
    }
  }
  let size = START_SIZE;
  let retries = 0;
  while (from <= to) {
    const end = from + size - 1n > to ? to : from + size - 1n;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const logs = await c.getLogs({ address: q.address, event: q.event as AbiEvent, args: q.args as any, fromBlock: from, toBlock: end, strict: false });
      out.push(...(logs as unknown as LooseLog[]));
      from = end + 1n;
      retries = 0;
    } catch (e) {
      if (limited(e)) {
        // Rate-limited: wait and ask for the same range again. Never shrink the chunk for this — smaller chunks mean
        // more calls, which is exactly what the limit is about. After a few tries, give up; the page retries later.
        if (retries >= MAX_RETRIES) throw e;
        retries++;
        await sleep(1000 * 2 ** (retries - 1)); // 1 s, 2 s, 4 s, 8 s
        continue;
      }
      if (size <= 500n) throw e;
      size /= 4n; // the range itself was refused
    }
  }
  // Only a read up to the chain head is remembered; a read of a fixed past range is cheap to repeat.
  if (q.toBlock === undefined) seen.set(key, { upTo: to, logs: out });
  return out;
}
