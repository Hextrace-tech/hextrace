import { type Address, type Hex, decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { ADDR } from "./addresses.ts";
import { RpcError, RpcUnavailable, type RpcPool, hex } from "./rpc.ts";
import { type Fact, type Launch, read, unknown } from "./types.ts";

const ABI = {
  stateView: parseAbi([
    "function getLiquidity(bytes32 poolId) view returns (uint128 liquidity)",
    "function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)",
  ]),
  v2: parseAbi(["function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)"]),
  v3: parseAbi(["function liquidity() view returns (uint128)"]),
  erc20: parseAbi(["function balanceOf(address) view returns (uint256)"]),
};

async function view<T>(rpc: RpcPool, to: Address, data: Hex, block: bigint, decode: (d: Hex) => T) {
  const { result, source } = await rpc.call<Hex>("eth_call", [{ to, data }, hex(block)]);
  return { value: decode(result), source };
}

export type PoolState = {
  /** Active liquidity at the current price (v3/v4 `liquidity`), or the pair's quote reserve for v2. */
  activeLiquidity: bigint;
  /** WETH or ETH sitting in a v2/v3 pool. Not available for v4, where all pools share the PoolManager. */
  quoteReserve?: bigint;
  /** v4 only: the LP fee in force right now (hundredths of a bip). For a dynamic-fee pool this is the hook's current choice. */
  lpFeeNow?: number;
  /** v4 only. */
  tick?: number;
};

/**
 * How much the pool can trade right now. A pool with zero active liquidity cannot fill a buy or a sell:
 * a swap then succeeds but moves nothing, which is what a pulled pool looks like.
 */
export async function poolState(rpc: RpcPool, l: Launch, block: bigint): Promise<Fact<PoolState>> {
  try {
    if (l.protocol === "uniswap-v4" && l.poolId) {
      const id = l.poolId;
      const liq = await view(rpc, ADDR.stateView, encodeFunctionData({ abi: ABI.stateView, functionName: "getLiquidity", args: [id] }), block, (d) =>
        decodeFunctionResult({ abi: ABI.stateView, functionName: "getLiquidity", data: d }),
      );
      const slot0 = await view(rpc, ADDR.stateView, encodeFunctionData({ abi: ABI.stateView, functionName: "getSlot0", args: [id] }), block, (d) =>
        decodeFunctionResult({ abi: ABI.stateView, functionName: "getSlot0", data: d }),
      );
      const [, tick, , lpFee] = slot0.value;
      return read({ activeLiquidity: liq.value, lpFeeNow: Number(lpFee), tick: Number(tick) }, liq.source);
    }
    if (l.protocol === "uniswap-v2" && l.pool && l.quote) {
      const r = await view(rpc, l.pool, encodeFunctionData({ abi: ABI.v2, functionName: "getReserves" }), block, (d) =>
        decodeFunctionResult({ abi: ABI.v2, functionName: "getReserves", data: d }),
      );
      const quoteIsZero = BigInt(l.quote) < BigInt(l.token!);
      const quoteReserve = quoteIsZero ? r.value[0] : r.value[1];
      return read({ activeLiquidity: quoteReserve, quoteReserve }, r.source);
    }
    if (l.protocol === "uniswap-v3" && l.pool && l.quote) {
      const liq = await view(rpc, l.pool, encodeFunctionData({ abi: ABI.v3, functionName: "liquidity" }), block, (d) =>
        decodeFunctionResult({ abi: ABI.v3, functionName: "liquidity", data: d }),
      );
      const bal = await view(rpc, l.quote, encodeFunctionData({ abi: ABI.erc20, functionName: "balanceOf", args: [l.pool] }), block, (d) =>
        decodeFunctionResult({ abi: ABI.erc20, functionName: "balanceOf", data: d }),
      );
      return read({ activeLiquidity: liq.value, quoteReserve: bal.value }, liq.source);
    }
    return unknown("No pool to read yet.");
  } catch (e) {
    if (e instanceof RpcUnavailable) return unknown("Pool state could not be read from any RPC.");
    if (e instanceof RpcError) return unknown(`Pool state read reverted: ${e.message}`, e.source);
    return unknown(`Pool state could not be decoded: ${(e as Error).message}`);
  }
}
