import { describe, expect, it } from "vitest";
import { type Address, decodeAbiParameters, encodeAbiParameters, encodeErrorResult, encodeEventTopics, parseAbi, toFunctionSelector } from "viem";
import { ADDR, NATIVE } from "../src/addresses.ts";
import { delegationTarget, minimalProxyTarget, scanBytecode, stripMetadata } from "../src/bytecode.ts";
import { EVENTS, logToLaunch, splitPair } from "../src/detect.ts";
import { DYNAMIC_FEE_FLAG, decodeFeeField, decodeHookFlags, hasHook } from "../src/hooks.ts";
import { describeRevert } from "../src/revert.ts";
import { ACT, encodeV4Swap, routeFor, v3Path } from "../src/router.ts";
import { otherRecipients, testerFor } from "../src/simulate.ts";
import { toJson } from "../src/types.ts";

const TOKEN = "0x1111111111111111111111111111111111111111" as Address;

describe("hook flags", () => {
  it("reads the low 14 bits of the hook address", () => {
    const f = decodeHookFlags("0x00000000000000000000000000000000000012c0");
    expect(f.bits).toBe(0x12c0);
    expect(f.set).toEqual(["afterInitialize", "beforeRemoveLiquidity", "beforeSwap", "afterSwap"]);
    expect(f.returnsDelta).toEqual([]);
  });

  it("names all fourteen flags and the four return-delta ones", () => {
    const f = decodeHookFlags("0xffffffffffffffffffffffffffffffffffff3fff");
    expect(f.set).toHaveLength(14);
    expect(f.returnsDelta).toEqual([
      "beforeSwapReturnDelta",
      "afterSwapReturnDelta",
      "afterAddLiquidityReturnDelta",
      "afterRemoveLiquidityReturnDelta",
    ]);
  });

  it("ignores bits above 13", () => {
    expect(decodeHookFlags("0x000000000000000000000000000000000000c000").set).toEqual([]);
  });

  it("knows when there is no hook", () => {
    expect(hasHook(NATIVE)).toBe(false);
    expect(hasHook("0x9ef247072B67ECA377bebe85F2Bc068Ff6C6A0cC")).toBe(true);
  });
});

describe("fee field", () => {
  it("separates dynamic, static and invalid fees", () => {
    expect(decodeFeeField(DYNAMIC_FEE_FLAG)).toEqual({ kind: "dynamic", raw: 0x800000 });
    expect(decodeFeeField(3000)).toEqual({ kind: "static", raw: 3000, percent: 0.3 });
    expect(decodeFeeField(0)).toEqual({ kind: "static", raw: 0, percent: 0 });
    expect(decodeFeeField(2_000_000).kind).toBe("invalid");
  });
});

describe("bytecode scan", () => {
  it("does not mistake PUSH data for an opcode", () => {
    expect(scanBytecode("0x60f4").opcodes).toEqual([]);
    expect(scanBytecode(`0x7f${"ff".repeat(32)}`).opcodes).toEqual([]);
  });

  it("finds watched opcodes as instructions", () => {
    expect(scanBytecode("0x6000f4").opcodes).toEqual(["DELEGATECALL"]);
    expect(scanBytecode("0x5ff5ff").opcodes).toEqual(["CREATE2", "SELFDESTRUCT"]);
  });

  it("finds watched selectors pushed with PUSH4", () => {
    const owner = toFunctionSelector("owner()").slice(2);
    const mint = toFunctionSelector("mint(address,uint256)").slice(2);
    const s = scanBytecode(`0x63${owner}63${mint}`);
    expect(s.selectors).toEqual(["mint(address,uint256)", "owner()"]);
  });

  it("survives a PUSH4 cut off at the end of the code", () => {
    expect(scanBytecode("0x638da5").selectors).toEqual([]);
  });

  it("cuts the Solidity metadata tail before scanning", () => {
    // a1 41 ff = a CBOR map; read as code it would contain SELFDESTRUCT (0xff).
    const code = "0x6000a141ff0003" as const;
    expect(stripMetadata(Uint8Array.from([0x60, 0x00, 0xa1, 0x41, 0xff, 0x00, 0x03]))).toEqual(Uint8Array.from([0x60, 0x00]));
    expect(scanBytecode(code).opcodes).toEqual([]);
    expect(scanBytecode(code).size).toBe(7);
  });

  it("recognises EIP-1167 minimal proxies and EIP-7702 delegations", () => {
    const target = "beefbeefbeefbeefbeefbeefbeefbeefbeefbeef";
    expect(minimalProxyTarget(`0x363d3d373d3d3d363d73${target}5af43d82803e903d91602b57fd5bf3`)).toBe(`0x${target}`);
    expect(minimalProxyTarget("0x6000")).toBeNull();
    expect(delegationTarget(`0xef0100${target}`)).toBe(`0x${target}`);
    expect(delegationTarget("0xef01")).toBeNull();
  });
});

describe("launch detection", () => {
  it("splits token and quote", () => {
    expect(splitPair(NATIVE, TOKEN)).toEqual({ token: TOKEN, quote: NATIVE });
    expect(splitPair(TOKEN, ADDR.weth)).toEqual({ token: TOKEN, quote: ADDR.weth });
    expect(splitPair(ADDR.weth, "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48")).toEqual({ token: null, quote: null });
    expect(splitPair(TOKEN, "0x2222222222222222222222222222222222222222")).toEqual({ token: null, quote: null });
  });

  it("decodes a v4 Initialize log into a launch with its pool key", () => {
    const id = `0x${"ab".repeat(32)}` as const;
    const hooks = "0x9ef247072B67ECA377bebe85F2Bc068Ff6C6A0cC";
    const topics = encodeEventTopics({ abi: EVENTS, eventName: "Initialize", args: { id, currency0: NATIVE, currency1: TOKEN } });
    const data = encodeAbiParameters(
      [{ type: "uint24" }, { type: "int24" }, { type: "address" }, { type: "uint160" }, { type: "int24" }],
      [DYNAMIC_FEE_FLAG, 60, hooks, 2n ** 96n, 0],
    );
    const l = logToLaunch({ address: ADDR.poolManager, topics: topics as `0x${string}`[], data, blockNumber: "0x10", transactionHash: `0x${"cd".repeat(32)}`, logIndex: "0x3" });
    expect(l?.protocol).toBe("uniswap-v4");
    expect(l?.token).toBe(TOKEN);
    expect(l?.poolId).toBe(id);
    expect(l?.key).toEqual({ currency0: NATIVE, currency1: TOKEN, fee: DYNAMIC_FEE_FLAG, tickSpacing: 60, hooks });
    expect(l?.block).toBe(16n);
  });

  it("ignores the same event from a contract that is not the PoolManager", () => {
    const topics = encodeEventTopics({ abi: EVENTS, eventName: "Initialize", args: { id: `0x${"00".repeat(32)}`, currency0: NATIVE, currency1: TOKEN } });
    const data = encodeAbiParameters(
      [{ type: "uint24" }, { type: "int24" }, { type: "address" }, { type: "uint160" }, { type: "int24" }],
      [3000, 60, NATIVE, 1n, 0],
    );
    expect(logToLaunch({ address: TOKEN, topics: topics as `0x${string}`[], data, blockNumber: "0x1", transactionHash: `0x${"00".repeat(32)}`, logIndex: "0x0" })).toBeNull();
  });
});

describe("router encoding", () => {
  const key = { currency0: NATIVE, currency1: TOKEN, fee: 0, tickSpacing: 60, hooks: "0x9ef247072B67ECA377bebe85F2Bc068Ff6C6A0cC" as Address };

  it("encodes a v4 exact-in swap as swap, settle all, take all", () => {
    const [actions, params] = decodeAbiParameters([{ type: "bytes" }, { type: "bytes[]" }], encodeV4Swap(key, true, 5n));
    expect(actions).toBe(`0x${[ACT.SWAP_EXACT_IN_SINGLE, ACT.SETTLE_ALL, ACT.TAKE_ALL].map((a) => a.toString(16).padStart(2, "0")).join("")}`);
    const [settleCurrency, settleMax] = decodeAbiParameters([{ type: "address" }, { type: "uint256" }], params[1]);
    const [takeCurrency] = decodeAbiParameters([{ type: "address" }, { type: "uint256" }], params[2]);
    expect(settleCurrency).toBe(NATIVE);
    expect(settleMax).toBe(5n);
    expect(takeCurrency).toBe(TOKEN);
  });

  it("packs a v3 path as token, fee, token", () => {
    expect(v3Path(TOKEN, 3000, ADDR.weth)).toBe(`0x${"11".repeat(20)}000bb8${ADDR.weth.slice(2).toLowerCase()}`);
  });

  it("only routes pools it can price in ETH", () => {
    const base = { block: 1n, txHash: `0x${"00".repeat(32)}` as const, logIndex: 0 };
    expect(routeFor({ ...base, protocol: "uniswap-v4", token: TOKEN, quote: NATIVE, key }).ok).toBe(true);
    expect(routeFor({ ...base, protocol: "uniswap-v4", token: TOKEN, quote: ADDR.weth, key: { ...key, currency0: ADDR.weth } }).ok).toBe(false);
    expect(routeFor({ ...base, protocol: "uniswap-v2", token: TOKEN, quote: ADDR.weth, pool: TOKEN }).ok).toBe(true);
    expect(routeFor({ ...base, protocol: "uniswap-cca", token: TOKEN, quote: null }).ok).toBe(false);
    expect(routeFor({ ...base, protocol: "uniswap-v2", token: null, quote: null }).ok).toBe(false);
  });
});

describe("revert reasons", () => {
  const abi = parseAbi(["error Error(string)", "error ExecutionFailed(uint256 commandIndex, bytes message)"]);
  it("reads Error(string) and unwraps the router's ExecutionFailed", () => {
    const inner = encodeErrorResult({ abi, errorName: "Error", args: ["TRANSFER_FAILED"] });
    expect(describeRevert(inner)).toBe('"TRANSFER_FAILED"');
    expect(describeRevert(encodeErrorResult({ abi, errorName: "ExecutionFailed", args: [0n, inner] }))).toBe('"TRANSFER_FAILED"');
  });
  it("falls back to the selector and handles empty data", () => {
    expect(describeRevert("0x12345678")).toBe("custom error 0x12345678");
    expect(describeRevert("0x")).toBe("reverted without a reason");
  });
});

describe("simulation helpers", () => {
  it("gives every offset its own trader", () => {
    expect(testerFor(0)).not.toBe(testerFor(20));
    expect(testerFor(5).toLowerCase().startsWith("0x7e57")).toBe(true);
  });

  it("lists value that went to anyone but the trader, router or pool", () => {
    const transfer = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
    const t = (a: string) => `0x${a.slice(2).toLowerCase().padStart(64, "0")}` as `0x${string}`;
    const tester = testerFor(0);
    const fee = "0x35B082B576538bb9040Ab07B79025299525992eF";
    const logs = [
      { address: `0x${"e".repeat(40)}` as Address, topics: [transfer, t(ADDR.universalRouter), t(fee)] as `0x${string}`[], data: "0x0a" as const },
      { address: TOKEN, topics: [transfer, t(ADDR.poolManager), t(tester)] as `0x${string}`[], data: "0x64" as const },
    ];
    const r = otherRecipients([{ status: "0x1", returnData: "0x", gasUsed: "0x0", logs }], TOKEN, tester, {
      protocol: "uniswap-v4",
      block: 1n,
      txHash: "0x00",
      logIndex: 0,
      token: TOKEN,
      quote: NATIVE,
    });
    expect(r).toEqual([{ address: fee, asset: "ETH", amount: 10n }]);
  });
});

describe("report json", () => {
  it("writes bigint as decimal strings", () => {
    expect(toJson({ a: 10n ** 20n }, 0)).toBe('{"a":"100000000000000000000"}');
  });
});
