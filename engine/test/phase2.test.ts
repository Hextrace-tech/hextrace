import { describe, expect, it } from "vitest";
import type { Address } from "viem";
import { NATIVE } from "../src/addresses.ts";
import { changes, isCritical } from "../src/diff.ts";
import { Etherscan, fundingTrail } from "../src/funding.ts";
import { Store, launchId, reviveLaunch } from "../src/store.ts";
import { summarize } from "../src/summary.ts";
import type { Fact, Launch, Report } from "../src/types.ts";

const TOKEN = "0x1111111111111111111111111111111111111111" as Address;
const launch: Launch = {
  protocol: "uniswap-v4",
  block: 100n,
  txHash: `0x${"ab".repeat(32)}`,
  logIndex: 7,
  token: TOKEN,
  quote: NATIVE,
  poolId: `0x${"cd".repeat(32)}`,
  key: { currency0: NATIVE, currency1: TOKEN, fee: 0, tickSpacing: 60, hooks: NATIVE },
};
const report = (block: bigint, facts: Record<string, Fact>): Report => ({
  version: 1,
  chainId: 1,
  launch,
  pin: { number: block, hash: `0x${"ef".repeat(32)}`, timestamp: 0n },
  facts,
  generatedAt: "2026-12-17T00:00:00.000Z",
});
const sellOk = (lossBps: number): Fact => ({
  state: "read",
  value: { offset: 0, block: 1n, ethIn: 1n, tokensReceived: 1n, ethBack: 1n, lossBps, buyGas: 1n, sellGas: 1n, otherRecipients: [] },
});

describe("store", () => {
  it("adds a launch once, schedules it, and keeps every report", () => {
    const s = new Store(":memory:");
    expect(launchId(launch)).toBe("100-7");
    expect(s.addLaunch(launch, 100n)).toBe(true);
    expect(s.addLaunch(launch, 100n)).toBe(false);
    expect(s.due(99n)).toHaveLength(0);
    expect(s.due(100n).map((r) => r.id)).toEqual(["100-7"]);

    const r1 = report(101n, { "token.symbol": { state: "read", value: "TIDE" }, "sell.n+0": sellOk(200) });
    s.saveReport("100-7", r1, 121n, summarize(r1));
    expect(s.due(120n)).toHaveLength(0);
    expect(s.get("100-7")?.symbol).toBe("TIDE");
    expect(s.get("100-7")?.checks).toBe(1);

    const r2 = report(121n, { "sell.n+0": sellOk(250) });
    s.saveReport("100-7", r2, null, summarize(r2));
    expect(s.reports("100-7").map((r) => r.pin_block)).toEqual([121, 101]);
    expect(s.due(10_000n)).toHaveLength(0);
    expect(reviveLaunch(s.get("100-7")!.launch_json).block).toBe(100n);
  });

  it("finds launches by tx, token and pool id, case-insensitively", () => {
    const s = new Store(":memory:");
    s.addLaunch(launch, 100n);
    expect(s.find(launch.txHash.toUpperCase().replace("0X", "0x")).map((r) => r.id)).toEqual(["100-7"]);
    expect(s.find(TOKEN).map((r) => r.id)).toEqual(["100-7"]);
    expect(s.find(launch.poolId!).map((r) => r.id)).toEqual(["100-7"]);
    expect(s.find("0x2222222222222222222222222222222222222222")).toEqual([]);
  });

  it("keeps watches per chat", () => {
    const s = new Store(":memory:");
    s.addLaunch(launch, 100n);
    s.watch("42", "100-7");
    s.watch("42", "100-7");
    expect(s.watchers("100-7")).toEqual(["42"]);
    expect(s.watchesOf("42")).toEqual(["100-7"]);
    expect(s.unwatch("42", "100-7")).toBe(true);
    expect(s.watchers("100-7")).toEqual([]);
  });
});

describe("changes between reports", () => {
  it("names liquidity, fee, owner, supply and sell changes with the block", () => {
    const before = report(200n, {
      "pool.state": { state: "read", value: { activeLiquidity: "1000", lpFeeNow: 30_000 } },
      "token.owner": { state: "read", value: "0x1234567890123456789012345678901234567890" },
      "token.totalSupply": { state: "read", value: "100" },
      "sell.n+0": sellOk(200),
    });
    const after = report(1_234_567n, {
      "pool.state": { state: "read", value: { activeLiquidity: 0n, lpFeeNow: 94_000 } },
      "token.owner": { state: "read", value: NATIVE },
      "token.totalSupply": { state: "read", value: 150n },
      "sell.n+0": { state: "revert", value: { offset: 0, block: 1n, step: "sell", reason: '"TRANSFER_FAILED"' }, note: "" },
    });
    const lines = changes(before, after);
    expect(lines).toContain("Active liquidity fell to 0 at block 1,234,567.");
    expect(lines).toContain("LP fee changed from 3.00% to 9.40% at block 1,234,567.");
    expect(lines.some((l) => l.startsWith("owner() changed"))).toBe(true);
    expect(lines).toContain("Total supply changed by +50.00%, from 100 to 150 at block 1,234,567.");
    expect(lines).toContain('The simulated sell now reverts at the sell step ("TRANSFER_FAILED") at block 1,234,567.');
  });

  it("ignores small supply, fee and loss moves that would only be noise", () => {
    const a = report(1n, {
      "token.totalSupply": { state: "read", value: "6414542640000000000000000" },
      "pool.state": { state: "read", value: { activeLiquidity: "1000", lpFeeNow: 3_000 } },
      "sell.n+0": sellOk(200),
    });
    const b = report(2n, {
      // +0.0097%: a mintable token's usual drift.
      "token.totalSupply": { state: "read", value: "6415166810000000000000000" },
      "pool.state": { state: "read", value: { activeLiquidity: "1000", lpFeeNow: 9_000 } },
      "sell.n+0": sellOk(600),
    });
    expect(changes(a, b)).toEqual([]);
  });

  it("marks only the urgent changes as critical", () => {
    expect(isCritical("Active liquidity fell to 0 at block 5.")).toBe(true);
    expect(isCritical("The simulated sell now reverts at the sell step (x) at block 5.")).toBe(true);
    expect(isCritical("owner() changed from 0x1234…7890 to 0x0000…0000 at block 5.")).toBe(true);
    expect(isCritical("Total supply changed by +5.00%, from 100 to 105 at block 5.")).toBe(false);
    expect(isCritical("Round-trip loss moved from 2.00% to 9.00% at block 5.")).toBe(false);
  });

  it("stays quiet when nothing meaningful moved", () => {
    const a = report(1n, { "sell.n+0": sellOk(200), "pool.state": { state: "read", value: { activeLiquidity: "1000" } } });
    const b = report(2n, { "sell.n+0": sellOk(250), "pool.state": { state: "read", value: { activeLiquidity: 900n } } });
    expect(changes(a, b)).toEqual([]);
  });
});

describe("token logo links", () => {
  it("keeps https and ipfs, drops anything else", async () => {
    const { cleanImageUrl } = await import("../src/logo.ts");
    expect(cleanImageUrl("https://i.imgur.com/DmRaHwo.jpeg")).toBe("https://i.imgur.com/DmRaHwo.jpeg");
    expect(cleanImageUrl("ipfs://bafy123/logo.png")).toBe("https://ipfs.io/ipfs/bafy123/logo.png");
    expect(cleanImageUrl("javascript:alert(1)")).toBeNull();
    expect(cleanImageUrl("http://insecure.example/x.png")).toBeNull();
    expect(cleanImageUrl('https://x.example/a.png" onerror="x')).toBeNull();
    expect(cleanImageUrl("")).toBeNull();
  });
});

describe("funding trail", () => {
  const ok = (result: unknown) => new Response(JSON.stringify({ status: "1", message: "OK", result }));
  const none = () => new Response(JSON.stringify({ status: "0", message: "No transactions found", result: [] }));

  it("follows first funding back and stops at a named exchange", async () => {
    const creator = "0x00000000000000000000000000000000000000c1";
    const mid = "0x00000000000000000000000000000000000000c2";
    const binance = "0x28C6c06298d514Db089934071355E5743bf21d60";
    const impl = (async (url: string) => {
      const q = new URL(url).searchParams;
      if (q.get("action") === "getcontractcreation") return ok([{ contractCreator: creator, txHash: "0xcreate" }]);
      if (q.get("action") === "txlistinternal") return none();
      const who = q.get("address")!.toLowerCase();
      const from = who === creator ? mid : binance;
      return ok([
        { hash: "0xout", blockNumber: "5", from: who, to: "0x9999999999999999999999999999999999999999", value: "1" },
        { hash: `0xin-${who.slice(-2)}`, blockNumber: "3", from, to: who, value: "500" },
      ]);
    }) as unknown as typeof fetch;
    const f = await fundingTrail(new Etherscan("test", impl), TOKEN);
    expect(f.state).toBe("read");
    const v = f.value!;
    expect(v.hops.map((h) => h.fundedBy?.toLowerCase())).toEqual([mid, binance.toLowerCase()]);
    expect(v.stoppedAt).toBe("Binance 14");
    expect(v.reason).toBe("named");
  }, 10_000);

  it("is unknown without a key", async () => {
    expect((await fundingTrail(null, TOKEN)).state).toBe("unknown");
  });
});
