import type { Hex } from "viem";
import { decodeFeeField, decodeHookFlags, hasHook } from "./hooks.ts";
import { type Etherscan, fundingTrail } from "./funding.ts";
import { tokenLogo } from "./logo.ts";
import { firstBuyers } from "./market.ts";
import { poolState } from "./pool.ts";
import { readProxySlots } from "./proxy.ts";
import { type RpcPool, hex } from "./rpc.ts";
import { sellPath } from "./simulate.ts";
import { codeFacts, tokenMeta } from "./token.ts";
import { type Fact, type Launch, type Pin, type Report, read, unknown } from "./types.ts";

export async function pinBlock(rpc: RpcPool, number?: bigint): Promise<Pin> {
  const tag = number === undefined ? "latest" : hex(number);
  const { result } = await rpc.call<{ number: Hex; hash: Hex; timestamp: Hex } | null>("eth_getBlockByNumber", [tag, false]);
  if (!result) throw new Error(`block ${tag} not found`);
  return { number: BigInt(result.number), hash: result.hash, timestamp: BigInt(result.timestamp) };
}

export type InspectOptions = {
  /** Block to pin every read to. Defaults to the latest block. */
  block?: bigint;
  /** ETH spent in each simulated buy. Defaults to 0.05 ETH. */
  ethIn?: bigint;
  /** Etherscan client for the funding trail. Without it the trail is reported as unknown. */
  etherscan?: Etherscan | null;
  /** Skip the funding trail (e.g. on re-checks, where it cannot change). */
  skipFunding?: boolean;
  /** Skip the logo lookup (a logo already found is carried over by the indexer). */
  skipLogo?: boolean;
};

/**
 * Builds a report for one launch. Every fact is read at the same pinned block, and each one stands alone:
 * a fact that cannot be read becomes `unknown` without stopping the others.
 */
export async function inspect(rpc: RpcPool, launch: Launch, opts: InspectOptions = {}): Promise<Report> {
  const pin = await pinBlock(rpc, opts.block);
  const ethIn = opts.ethIn ?? 5n * 10n ** 16n;
  const facts: Record<string, Fact> = {};

  facts["launch.kind"] = read(launch.protocol);

  if (launch.protocol === "uniswap-v4" && launch.key) {
    const key = launch.key;
    facts["pool.fee"] = read(decodeFeeField(key.fee));
    if (hasHook(key.hooks)) {
      facts["hook.address"] = read(key.hooks);
      facts["hook.flags"] = read(decodeHookFlags(key.hooks));
      facts["hook.code"] = await codeFacts(rpc, key.hooks, pin.number);
      facts["hook.proxy"] = await readProxySlots(rpc, key.hooks, pin.number);
    } else {
      facts["hook.address"] = read(null, undefined, "This pool has no hook.");
    }
  }

  if (launch.protocol === "uniswap-cca") {
    facts["auction.address"] = launch.auction ? read(launch.auction) : unknown("Auction address missing from the log.");
    facts["auction.amount"] = launch.auctionAmount !== undefined ? read(launch.auctionAmount) : unknown("Auction amount missing.");
  }

  if (!launch.token) {
    facts["token.address"] = unknown("Neither side of the pool is a known quote asset, so the launched token is not identified.");
    return { version: 1, chainId: 1, launch, pin, facts, generatedAt: new Date().toISOString() };
  }

  facts["token.address"] = read(launch.token);
  Object.assign(facts, await tokenMeta(rpc, launch.token, pin.number));
  if (!opts.skipLogo) facts["token.logo"] = await tokenLogo(rpc, launch.token, pin.number);
  facts["token.code"] = await codeFacts(rpc, launch.token, pin.number);
  facts["token.proxy"] = await readProxySlots(rpc, launch.token, pin.number);

  facts["pool.state"] = await poolState(rpc, launch, pin.number);
  Object.assign(facts, await sellPath(rpc, launch, pin, ethIn));

  const supply = facts["token.totalSupply"];
  facts["buyers.first3"] = await firstBuyers(rpc, launch, supply.state === "read" ? (supply.value as bigint) : undefined, pin.number);
  if (!opts.skipFunding) facts["funding.trail"] = await fundingTrail(opts.etherscan ?? null, launch.token);

  return { version: 1, chainId: 1, launch, pin, facts, generatedAt: new Date().toISOString() };
}

/** Counts how a report reads at a glance: facts read, unknown, reverted. */
export function tally(r: Report) {
  const t = { read: 0, unknown: 0, revert: 0 };
  for (const f of Object.values(r.facts)) t[f.state]++;
  return t;
}
