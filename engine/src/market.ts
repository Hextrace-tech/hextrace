import { type Address, type Hex, decodeEventLog, getAddress, pad, parseAbi, toEventSelector } from "viem";
import { ADDR } from "./addresses.ts";
import { RpcUnavailable, type RpcPool, getLogs } from "./rpc.ts";
import { type Fact, type Launch, read, unknown } from "./types.ts";

const SWAP = parseAbi([
  "event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)",
  "event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to)",
  "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)",
]);
const TOPIC_V4 = toEventSelector(SWAP[0]);
const TOPIC_V2 = toEventSelector(SWAP[1]);
const TOPIC_V3 = toEventSelector(SWAP[2]);
const TRANSFER = parseAbi(["event Transfer(address indexed from, address indexed to, uint256 value)"]);
const TOPIC_TRANSFER = toEventSelector(TRANSFER[0]);

type Log = { address: Address; topics: Hex[]; data: Hex; blockNumber: Hex; transactionHash: Hex };

const logs = (rpc: RpcPool, filter: { address: Address; topics: (Hex | null)[] }, from: bigint, to: bigint) =>
  getLogs<Log>(rpc, filter, from, to);

/** Is the launched token currency0 (lower address) of its pool? Needed to read swap amounts the right way round. */
const tokenIsZero = (l: Launch) => BigInt(l.token!) < BigInt(l.quote!);

export type SwapCount = { buys: number; sells: number; from: bigint; to: bigint };

/**
 * Counts real swaps in the pool since launch: sells (token in, quote out) and buys. Used by the replay to compare
 * the simulated sell with what actually happened on-chain.
 */
export async function countSwaps(rpc: RpcPool, l: Launch, to: bigint): Promise<Fact<SwapCount>> {
  if (!l.token || !l.quote) return unknown("No token/quote pair to count swaps for.");
  try {
    let buys = 0;
    let sells = 0;
    const zero = tokenIsZero(l);
    if (l.protocol === "uniswap-v4" && l.poolId) {
      for (const log of await logs(rpc, { address: ADDR.poolManager, topics: [TOPIC_V4, l.poolId] }, l.block, to)) {
        const { args } = decodeEventLog({ abi: SWAP, data: log.data, topics: log.topics as [Hex, ...Hex[]] }) as { args: { amount0: bigint; amount1: bigint } };
        // v4 amounts are from the swapper's side: negative = paid in.
        const tokenDelta = zero ? args.amount0 : args.amount1;
        if (tokenDelta < 0n) sells++;
        else if (tokenDelta > 0n) buys++;
      }
    } else if (l.protocol === "uniswap-v2" && l.pool) {
      for (const log of await logs(rpc, { address: l.pool, topics: [TOPIC_V2] }, l.block, to)) {
        const { args } = decodeEventLog({ abi: SWAP, data: log.data, topics: log.topics as [Hex, ...Hex[]] }) as {
          args: { amount0In: bigint; amount1In: bigint };
        };
        const tokenIn = zero ? args.amount0In : args.amount1In;
        if (tokenIn > 0n) sells++;
        else buys++;
      }
    } else if (l.protocol === "uniswap-v3" && l.pool) {
      for (const log of await logs(rpc, { address: l.pool, topics: [TOPIC_V3] }, l.block, to)) {
        const { args } = decodeEventLog({ abi: SWAP, data: log.data, topics: log.topics as [Hex, ...Hex[]] }) as { args: { amount0: bigint; amount1: bigint } };
        // v3 amounts are from the pool's side: positive = the pool received it.
        const tokenDelta = zero ? args.amount0 : args.amount1;
        if (tokenDelta > 0n) sells++;
        else if (tokenDelta < 0n) buys++;
      }
    } else return unknown("Swap counting is not available for this launch type.");
    return read({ buys, sells, from: l.block, to });
  } catch (e) {
    if (e instanceof RpcUnavailable) return unknown("Swap logs could not be read from any RPC.");
    return unknown(`Swap logs could not be read: ${(e as Error).message}`);
  }
}

export type FirstBuyer = { wallet: Address; block: bigint; amount: bigint; shareBps: number; txs: number };
export type FirstBuyers = { blocks: [bigint, bigint]; wallets: FirstBuyer[]; totalShareBps: number; complete: boolean };

/**
 * Wallets that bought in the launch block and the two after it, and the share of supply they received.
 * A buy is a token transfer out of the pool side; it is credited to the transaction's sender (the wallet that
 * signed), never to a router address.
 */
export async function firstBuyers(rpc: RpcPool, l: Launch, totalSupply: bigint | undefined, latest: bigint): Promise<Fact<FirstBuyers>> {
  if (!l.token) return unknown("No token to follow.");
  if (!totalSupply || totalSupply === 0n) return unknown("Total supply unknown, so shares cannot be computed.");
  const poolSide = l.protocol === "uniswap-v4" ? ADDR.poolManager : l.pool;
  if (!poolSide) return unknown("No pool to follow yet.");
  const end = l.block + 2n < latest ? l.block + 2n : latest;
  try {
    const out = await logs(rpc, { address: l.token, topics: [TOPIC_TRANSFER, pad(poolSide)] }, l.block, end);
    const senders = new Map<Hex, Address>();
    for (const log of out.slice(0, 120)) {
      if (senders.has(log.transactionHash)) continue;
      const { result } = await rpc.call<{ from: Address } | null>("eth_getTransactionByHash", [log.transactionHash]);
      if (result) senders.set(log.transactionHash, getAddress(result.from));
    }
    const per = new Map<string, FirstBuyer>();
    for (const log of out) {
      const from = senders.get(log.transactionHash);
      if (!from) continue;
      const amount = BigInt(log.data);
      const prev = per.get(from);
      per.set(from, {
        wallet: from,
        block: prev?.block ?? BigInt(log.blockNumber),
        amount: (prev?.amount ?? 0n) + amount,
        shareBps: 0,
        txs: (prev?.txs ?? 0) + 1,
      });
    }
    const wallets = [...per.values()]
      .map((w) => ({ ...w, shareBps: Number((w.amount * 10_000n) / totalSupply) }))
      .sort((a, b) => (b.amount > a.amount ? 1 : -1));
    const totalShareBps = wallets.reduce((s, w) => s + w.shareBps, 0);
    return read({ blocks: [l.block, end], wallets, totalShareBps, complete: end === l.block + 2n && out.length <= 120 });
  } catch (e) {
    if (e instanceof RpcUnavailable) return unknown("Transfer logs could not be read from any RPC.");
    return unknown(`Transfer logs could not be read: ${(e as Error).message}`);
  }
}
