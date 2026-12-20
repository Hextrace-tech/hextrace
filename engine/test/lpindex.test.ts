import { describe, expect, it } from "vitest";
import { encodeAbiParameters, encodeEventTopics, parseAbi, type Hex } from "viem";
import { LAUNCHPAD, LaunchpadIndex } from "../src/lpindex.ts";
import type { RpcPool } from "../src/rpc.ts";
import { Store } from "../src/store.ts";

const MIGRATOR =
  "(address token, address currency, uint64 migrationBlock, uint128 reservedTokenAmountForLP, address recipient, address positionRecipient, (uint24 fee, int24 tickSpacing, address hook) poolParameters, bytes positionDefinitions, bytes lpAllocationSchedule)";
const ev = parseAbi([`event InitializerCreated(address indexed initializer, ${MIGRATOR} migrationParams)`]);
const bidEv = parseAbi(["event BidSubmitted(uint256 indexed id, address indexed owner, uint256 priceQ96, uint128 amount)"]);
const OURS = "0x1111111111111111111111111111111111111111";
const THEIRS = "0x2222222222222222222222222222222222222222";
const B = (n: bigint) => `0x${n.toString(16)}` as Hex;
const start = LAUNCHPAD.fromBlock;

function created(auction: string, positionRecipient: `0x${string}`, block: bigint, i: number) {
  const params = {
    token: "0x3333333333333333333333333333333333333333",
    currency: "0x0000000000000000000000000000000000000000",
    migrationBlock: 1n,
    reservedTokenAmountForLP: 1n,
    recipient: "0x4444444444444444444444444444444444444444",
    positionRecipient,
    poolParameters: { fee: 3000, tickSpacing: 60, hook: "0x0000000000000000000000000000000000000000" },
    positionDefinitions: "0x",
    lpAllocationSchedule: "0x",
  } as const;
  const comps = ev[0].inputs[1];
  return {
    address: LAUNCHPAD.lbpStrategy,
    topics: encodeEventTopics({ abi: ev, eventName: "InitializerCreated", args: { initializer: auction as Hex } }) as Hex[],
    data: encodeAbiParameters([comps], [params]),
    blockNumber: B(block),
    transactionHash: `0x${String(i).padStart(64, "0")}` as Hex,
    logIndex: "0x0" as Hex,
  };
}

const bid = (auction: string, block: bigint, i: number) => ({
  address: auction,
  topics: encodeEventTopics({ abi: bidEv, eventName: "BidSubmitted", args: { id: 0n, owner: "0x5555555555555555555555555555555555555555" } }) as Hex[],
  data: encodeAbiParameters([{ type: "uint256" }, { type: "uint128" }], [1n, 10n ** 16n]),
  blockNumber: B(block),
  transactionHash: `0x${String(i).padStart(64, "0")}` as Hex,
  logIndex: "0x1" as Hex,
});

describe("launchpad log index", () => {
  it("finds our sales, keeps their bids from the same stretch, and serves logs back by topic", async () => {
    const all = [created(OURS, LAUNCHPAD.feeSplitter, start + 5n, 1), created(THEIRS, "0x9999999999999999999999999999999999999999", start + 6n, 2), bid(OURS, start + 60n, 3), bid(THEIRS, start + 61n, 4)];
    // A fake node: answers eth_getLogs for whatever addresses are asked, inside the range.
    const rpc = {
      call: async (_m: string, [f]: [{ address: string[]; fromBlock: Hex; toBlock: Hex }]) => ({
        result: all.filter((l) => f.address.map((a) => a.toLowerCase()).includes(l.address.toLowerCase()) && BigInt(l.blockNumber) >= BigInt(f.fromBlock) && BigInt(l.blockNumber) <= BigInt(f.toBlock)),
        source: "test",
      }),
    } as unknown as RpcPool;
    const store = new Store(":memory:");
    const lp = new LaunchpadIndex(store, rpc, () => {});
    await lp.tick(start + 100n);
    expect(lp.upTo).toBe(start + 100n);
    expect(lp.auctions()).toEqual([OURS]);
    expect(lp.covers(OURS)).toBe(true);
    expect(lp.covers(THEIRS)).toBe(false);
    // The bid on our sale was in the same stretch as its creation, and is kept; the other sale's is not.
    expect(lp.logs(OURS, [])).toHaveLength(1);
    expect(lp.logs(THEIRS, [])).toHaveLength(0);
    const t0 = encodeEventTopics({ abi: ev, eventName: "InitializerCreated" })[0] as string;
    const ours = encodeEventTopics({ abi: ev, eventName: "InitializerCreated", args: { initializer: OURS as Hex } })[1] as string;
    expect(lp.logs(LAUNCHPAD.lbpStrategy, [t0])).toHaveLength(2);
    expect(lp.logs(LAUNCHPAD.lbpStrategy, [t0, ours])).toHaveLength(1);
    expect(lp.logs(LAUNCHPAD.lbpStrategy, [t0], start + 6n)).toHaveLength(1);
  });
});
