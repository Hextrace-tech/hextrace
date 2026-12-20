import type { Address, Hex } from "viem";

/**
 * read    — the value was read from the chain at the pinned block.
 * unknown — the value could not be read (method missing, RPC down, pattern not found). Never shown as "clear".
 * revert  — a simulated call reverted; the step and reason are in `value`.
 */
export type FactState = "read" | "unknown" | "revert";

export type Fact<T = unknown> = {
  state: FactState;
  value?: T;
  /** Plain-words explanation, mainly for unknown and revert. */
  note?: string;
  /** Host of the RPC that answered, so a reader can ask the same node again. */
  source?: string;
};

export type Pin = { number: bigint; hash: Hex; timestamp: bigint };

export type Protocol = "uniswap-v2" | "uniswap-v3" | "uniswap-v4" | "uniswap-cca";

export type PoolKey = {
  currency0: Address;
  currency1: Address;
  fee: number;
  tickSpacing: number;
  hooks: Address;
};

export type Launch = {
  protocol: Protocol;
  block: bigint;
  txHash: Hex;
  logIndex: number;
  /** The launched token, or null when neither side is a known quote asset. */
  token: Address | null;
  /** The money side: native ETH (zero address), WETH, a stablecoin, or null. */
  quote: Address | null;
  /** v2 pair / v3 pool contract. v4 pools have no address of their own. */
  pool?: Address;
  /** v4 only. */
  poolId?: Hex;
  key?: PoolKey;
  /** v3 only. */
  fee?: number;
  /** CCA only. */
  auction?: Address;
  auctionAmount?: bigint;
};

export type Report = {
  version: 1;
  chainId: 1;
  launch: Launch;
  pin: Pin;
  facts: Record<string, Fact>;
  generatedAt: string;
};

export const read = <T>(value: T, source?: string, note?: string): Fact<T> => ({ state: "read", value, source, note });
export const unknown = (note: string, source?: string): Fact<never> => ({ state: "unknown", note, source });
export const reverted = <T>(value: T, note: string, source?: string): Fact<T> => ({ state: "revert", value, note, source });

/** JSON with bigint as decimal strings, so reports can be stored and diffed. */
export function toJson(x: unknown, space = 2): string {
  return JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? v.toString() : v), space);
}
