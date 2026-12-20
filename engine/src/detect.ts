import { type Address, type Hex, decodeEventLog, getAddress, parseAbi, toEventSelector } from "viem";
import { ADDR, QUOTES } from "./addresses.ts";
import { type RpcPool, getLogs } from "./rpc.ts";
import type { Launch } from "./types.ts";

export const EVENTS = parseAbi([
  "event Initialize(bytes32 indexed id, address indexed currency0, address indexed currency1, uint24 fee, int24 tickSpacing, address hooks, uint160 sqrtPriceX96, int24 tick)",
  "event PairCreated(address indexed token0, address indexed token1, address pair, uint256 allPairsLength)",
  "event PoolCreated(address indexed token0, address indexed token1, uint24 indexed fee, int24 tickSpacing, address pool)",
  "event AuctionCreated(address indexed auction, address indexed token, uint256 amount, bytes configData)",
]);

export const TOPIC = {
  initialize: toEventSelector(EVENTS[0]),
  pairCreated: toEventSelector(EVENTS[1]),
  poolCreated: toEventSelector(EVENTS[2]),
  auctionCreated: toEventSelector(EVENTS[3]),
};

export type RawLog = {
  address: Address;
  topics: Hex[];
  data: Hex;
  blockNumber: Hex;
  transactionHash: Hex;
  logIndex: Hex;
};

const isQuote = (a: string) => a.toLowerCase() in QUOTES;

/** Splits a pair into (token, quote). Prefers ETH/WETH as the quote, then a stablecoin. */
export function splitPair(a: Address, b: Address): { token: Address | null; quote: Address | null } {
  const rank = (x: Address) => {
    const q = QUOTES[x.toLowerCase()];
    return q === "ETH" || q === "WETH" ? 2 : q ? 1 : 0;
  };
  const ra = rank(a);
  const rb = rank(b);
  // Exactly one side must be a quote asset. Two plain tokens, or two quotes (WETH/USDC), are not a token launch.
  if (ra > 0 && rb === 0) return { token: getAddress(b), quote: getAddress(a) };
  if (rb > 0 && ra === 0) return { token: getAddress(a), quote: getAddress(b) };
  return { token: null, quote: null };
}

/** Turns one factory / PoolManager log into a Launch, or null when the log is not one of ours. */
export function logToLaunch(log: RawLog): Launch | null {
  const base = {
    block: BigInt(log.blockNumber),
    txHash: log.transactionHash,
    logIndex: Number(BigInt(log.logIndex)),
  };
  const addr = log.address.toLowerCase();
  const t0 = log.topics[0];
  try {
    if (t0 === TOPIC.initialize && addr === ADDR.poolManager.toLowerCase()) {
      const { args } = decodeEventLog({ abi: EVENTS, eventName: "Initialize", topics: log.topics as [Hex, ...Hex[]], data: log.data });
      const { token, quote } = splitPair(args.currency0, args.currency1);
      return {
        ...base,
        protocol: "uniswap-v4",
        token,
        quote,
        poolId: args.id,
        key: {
          currency0: getAddress(args.currency0),
          currency1: getAddress(args.currency1),
          fee: Number(args.fee),
          tickSpacing: Number(args.tickSpacing),
          hooks: getAddress(args.hooks),
        },
      };
    }
    if (t0 === TOPIC.pairCreated && addr === ADDR.v2Factory.toLowerCase()) {
      const { args } = decodeEventLog({ abi: EVENTS, eventName: "PairCreated", topics: log.topics as [Hex, ...Hex[]], data: log.data });
      const { token, quote } = splitPair(args.token0, args.token1);
      return { ...base, protocol: "uniswap-v2", token, quote, pool: getAddress(args.pair) };
    }
    if (t0 === TOPIC.poolCreated && addr === ADDR.v3Factory.toLowerCase()) {
      const { args } = decodeEventLog({ abi: EVENTS, eventName: "PoolCreated", topics: log.topics as [Hex, ...Hex[]], data: log.data });
      const { token, quote } = splitPair(args.token0, args.token1);
      return { ...base, protocol: "uniswap-v3", token, quote, pool: getAddress(args.pool), fee: Number(args.fee) };
    }
    if (t0 === TOPIC.auctionCreated && addr === ADDR.ccaFactory.toLowerCase()) {
      const { args } = decodeEventLog({ abi: EVENTS, eventName: "AuctionCreated", topics: log.topics as [Hex, ...Hex[]], data: log.data });
      return {
        ...base,
        protocol: "uniswap-cca",
        token: getAddress(args.token),
        quote: null,
        auction: getAddress(args.auction),
        auctionAmount: args.amount,
      };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Finds every new Uniswap v2/v3/v4 pool and CCA auction between two blocks, from the logs themselves.
 * Launches sent through private relays land in blocks like any other, so they are found too.
 */
export async function detectLaunches(rpc: RpcPool, from: bigint, to: bigint): Promise<Launch[]> {
  // One query covers all four sources: any of the four contracts, any of the four events.
  const logs = await getLogs<RawLog>(
    rpc,
    {
      address: [ADDR.poolManager, ADDR.v2Factory, ADDR.v3Factory, ADDR.ccaFactory],
      topics: [[TOPIC.initialize, TOPIC.pairCreated, TOPIC.poolCreated, TOPIC.auctionCreated]],
    },
    from,
    to,
  );
  const out = logs.map(logToLaunch).filter((l): l is Launch => l !== null);
  return out.sort((x, y) => (x.block === y.block ? x.logIndex - y.logIndex : Number(x.block - y.block)));
}

/** Reads the launch logs of one transaction (e.g. a tx hash pasted by a user). */
export async function launchesInTx(rpc: RpcPool, txHash: Hex): Promise<Launch[]> {
  const { result } = await rpc.call<{ logs: RawLog[] } | null>("eth_getTransactionReceipt", [txHash]);
  if (!result) return [];
  return result.logs.map(logToLaunch).filter((l): l is Launch => l !== null);
}

export const isEthQuoted = (l: Launch) => l.quote !== null && (QUOTES[l.quote.toLowerCase()] === "ETH" || QUOTES[l.quote.toLowerCase()] === "WETH");
export { isQuote };
