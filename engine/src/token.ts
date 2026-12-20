import { type Address, type Hex, decodeFunctionResult, encodeFunctionData } from "viem";
import { scanBytecode, minimalProxyTarget, delegationTarget, type Scan } from "./bytecode.ts";
import { ABI } from "./router.ts";
import { RpcError, RpcUnavailable, type RpcPool, hex } from "./rpc.ts";
import { type Fact, read, unknown } from "./types.ts";

type ReadFn = "name" | "symbol" | "decimals" | "totalSupply" | "owner";

async function ethCall<T>(rpc: RpcPool, to: Address, fn: ReadFn, block: bigint): Promise<Fact<T>> {
  try {
    const data = encodeFunctionData({ abi: ABI.erc20, functionName: fn });
    const { result, source } = await rpc.call<Hex>("eth_call", [{ to, data }, hex(block)]);
    const value = decodeFunctionResult({ abi: ABI.erc20, functionName: fn, data: result }) as T;
    return read(value, source);
  } catch (e) {
    if (e instanceof RpcUnavailable) return unknown(`${fn}() could not be read from any RPC.`);
    if (e instanceof RpcError)
      return /revert/i.test(e.message) || e.code === 3
        ? unknown(`${fn}() reverted or is missing.`, e.source)
        : unknown(`${fn}() could not be read: ${e.message}`, e.source);
    return unknown(`${fn}() returned data that could not be decoded.`);
  }
}

export async function tokenMeta(rpc: RpcPool, token: Address, block: bigint) {
  return {
    "token.name": await ethCall<string>(rpc, token, "name", block),
    "token.symbol": await ethCall<string>(rpc, token, "symbol", block),
    "token.decimals": await ethCall<number>(rpc, token, "decimals", block),
    "token.totalSupply": await ethCall<bigint>(rpc, token, "totalSupply", block),
    // owner() returning the zero address reads as "ownership renounced"; a missing owner() stays unknown.
    "token.owner": await ethCall<Address>(rpc, token, "owner", block),
  };
}

export type CodeFacts = Scan & { minimalProxyTo?: Hex; delegatesTo?: Hex };

/** Runtime code facts: size, watched opcodes and selectors, EIP-1167 / EIP-7702 forwarding. */
export async function codeFacts(rpc: RpcPool, target: Address, block: bigint): Promise<Fact<CodeFacts>> {
  try {
    const { result, source } = await rpc.call<Hex>("eth_getCode", [target, hex(block)]);
    if (result === "0x") return unknown("No code at this address at the pinned block.", source);
    const scan = scanBytecode(result);
    const minimal = minimalProxyTarget(result);
    const delegated = delegationTarget(result);
    return read({ ...scan, ...(minimal ? { minimalProxyTo: minimal } : {}), ...(delegated ? { delegatesTo: delegated } : {}) }, source);
  } catch (e) {
    if (e instanceof RpcUnavailable) return unknown("Code could not be read from any RPC.");
    return unknown(`Code read failed: ${(e as Error).message}`);
  }
}
