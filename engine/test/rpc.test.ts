import { describe, expect, it } from "vitest";
import { RpcError, RpcPool, RpcUnavailable } from "../src/rpc.ts";

type Reply = { result?: unknown; error?: { code: number; message: string }; status?: number };

/** A fake fetch whose answers depend on the host and method, and that records who was asked. */
function fakeFetch(answer: (host: string, method: string) => Reply) {
  const calls: string[] = [];
  const impl = (async (url: string, init: { body: string }) => {
    const host = new URL(url).host;
    const { method } = JSON.parse(init.body);
    calls.push(`${host}:${method}`);
    const a = answer(host, method);
    const body = a.error ? { jsonrpc: "2.0", id: 1, error: a.error } : { jsonrpc: "2.0", id: 1, result: a.result };
    return new Response(JSON.stringify(body), { status: a.status ?? 200 });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const URLS = ["https://a.test", "https://b.test", "https://c.test"];

describe("RpcPool", () => {
  it("moves on when a node lacks the method, and stops asking it for that method", async () => {
    const f = fakeFetch((host) => (host === "a.test" ? { error: { code: -32601, message: "method not found" } } : { result: "0x1" }));
    const rpc = new RpcPool(URLS, { fetchImpl: f.impl, minGapMs: 0, backoffMs: [1, 1] });
    const first = await rpc.call("eth_simulateV1", []);
    expect(first).toEqual({ result: "0x1", source: "b.test" });
    for (let i = 0; i < 3; i++) await rpc.call("eth_simulateV1", []);
    expect(f.calls.filter((c) => c === "a.test:eth_simulateV1")).toHaveLength(1);
  });

  it("skips a node whose log range is too small", async () => {
    const f = fakeFetch((host) =>
      host === "a.test" ? { error: { code: -32602, message: "eth_getLogs is limited to 0 - 50 blocks range" } } : { result: [] },
    );
    const rpc = new RpcPool(URLS, { fetchImpl: f.impl, minGapMs: 0, backoffMs: [1, 1] });
    expect((await rpc.call("eth_getLogs", [])).source).toBe("b.test");
  });

  it("retries on rate limits and HTTP 429", async () => {
    const f = fakeFetch((host) =>
      host === "a.test" ? { status: 429, result: null } : host === "b.test" ? { error: { code: -32005, message: "rate limit exceeded" } } : { result: 7 },
    );
    const rpc = new RpcPool(URLS, { fetchImpl: f.impl, minGapMs: 0, backoffMs: [1, 1] });
    expect(await rpc.call("eth_blockNumber", [])).toEqual({ result: 7, source: "c.test" });
  });

  it("does not hide a real revert behind another node", async () => {
    const f = fakeFetch(() => ({ error: { code: 3, message: "execution reverted" } }));
    const rpc = new RpcPool(URLS, { fetchImpl: f.impl, minGapMs: 0, backoffMs: [1, 1] });
    await expect(rpc.call("eth_call", [])).rejects.toBeInstanceOf(RpcError);
    expect(f.calls).toHaveLength(1);
  });

  it("reads the reason from an HTTP 400 JSON error and skips that node for that range", async () => {
    const f = fakeFetch((host) =>
      host === "a.test" ? { status: 400, error: { code: 35, message: "ranges over 100 blocks are not supported on free plan" } } : { result: [] },
    );
    const rpc = new RpcPool(URLS, { fetchImpl: f.impl, minGapMs: 0, backoffMs: [1, 1] });
    // Three calls rotate through all three nodes, so a.test comes up once per range size.
    for (let i = 0; i < 3; i++) await rpc.call("eth_getLogs", [], "eth_getLogs:500");
    for (let i = 0; i < 3; i++) await rpc.call("eth_getLogs", [], "eth_getLogs:50");
    expect(f.calls.filter((c) => c.startsWith("a.test"))).toHaveLength(2);
  });

  it("waits and tries again when every node is only rate limited", async () => {
    let n = 0;
    const f = fakeFetch(() => (n++ < 3 ? { status: 429 } : { result: "ok" }));
    const rpc = new RpcPool(URLS, { fetchImpl: f.impl, minGapMs: 0, backoffMs: [1, 1] });
    expect((await rpc.call("eth_chainId", [])).result).toBe("ok");
  });

  it("rests a node whose quota is used up", async () => {
    const f = fakeFetch((host) =>
      host === "a.test" ? { error: { code: -32001, message: "You've reached the usage limit for your current plan" } } : { result: 1 },
    );
    const rpc = new RpcPool(URLS, { fetchImpl: f.impl, minGapMs: 0, backoffMs: [1, 1] });
    for (let i = 0; i < 6; i++) await rpc.call("eth_call", []);
    expect(f.calls.filter((c) => c.startsWith("a.test"))).toHaveLength(1);
  });

  it("reports unavailable when every node fails", async () => {
    const f = fakeFetch(() => ({ status: 502 }));
    const rpc = new RpcPool(URLS, { fetchImpl: f.impl, minGapMs: 0, backoffMs: [1, 1] });
    await expect(rpc.call("eth_getCode", [])).rejects.toBeInstanceOf(RpcUnavailable);
  });
});
