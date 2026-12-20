import { type Address, type Hex, decodeFunctionResult, encodeFunctionData, getAddress, toEventSelector } from "viem";
import { ADDR } from "./addresses.ts";
import { ABI, type Tx, approvals, routeFor } from "./router.ts";
import { describeRevert } from "./revert.ts";
import { RpcError, RpcUnavailable, type RpcPool, hex } from "./rpc.ts";
import { type Fact, type Launch, type Pin, read, reverted, unknown } from "./types.ts";

const TRANSFER = toEventSelector("event Transfer(address indexed from, address indexed to, uint256 value)");
/** eth_simulateV1 with traceTransfers reports plain ETH movements as logs from this address. */
const ETH_PSEUDO = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
const START_BALANCE = 100n * 10n ** 18n;

type SimCall = { status: Hex; returnData: Hex; gasUsed: Hex; logs: { address: Address; topics: Hex[]; data: Hex }[]; error?: { code: number; message: string; data?: Hex } };
type SimBlock = { number: Hex; calls: SimCall[] };

export type RoundTrip = {
  /** Blocks after the pinned block at which the round trip ran (0 = the next block). */
  offset: number;
  block: bigint;
  ethIn: bigint;
  tokensReceived: bigint;
  ethBack: bigint;
  /** (ethIn - ethBack) / ethIn in basis points. Includes LP fee, price impact and any token or hook fee. */
  lossBps: number;
  buyGas: bigint;
  sellGas: bigint;
  /** Addresses, other than the trader, the router and the pool, that received the token or ETH during the trade. */
  otherRecipients: { address: Address; asset: "ETH" | "token"; amount: bigint }[];
};

export type RoundTripRevert = { offset: number; block: bigint; step: "buy" | "approve" | "sell"; reason: string; tokensReceived?: bigint };

/** A different simulated trader per run, so runs never share state. "7e57" reads as "test". */
export const testerFor = (offset: number): Address => getAddress(`0x7e57${offset.toString(16).padStart(36, "0")}`);

const call = (from: Address, tx: Tx) => ({ from, to: tx.to, data: tx.data, ...(tx.value ? { value: hex(tx.value) } : {}) });

async function simulate(rpc: RpcPool, pin: Pin, offset: number, from: Address, txs: Tx[]) {
  const params = {
    blockStateCalls: [
      {
        blockOverrides: { number: hex(pin.number + 1n + BigInt(offset)), time: hex(pin.timestamp + 12n * BigInt(1 + offset)) },
        stateOverrides: { [from]: { balance: hex(START_BALANCE) } },
        calls: txs.map((t) => call(from, t)),
      },
    ],
    validation: false,
    traceTransfers: true,
  };
  const { result, source } = await rpc.call<SimBlock[]>("eth_simulateV1", [params, hex(pin.number)]);
  const block = result[result.length - 1];
  return { calls: block.calls, block: BigInt(block.number), source };
}

const ok = (c: SimCall) => BigInt(c.status) === 1n;
const why = (c: SimCall) => describeRevert(c.error?.data ?? (c.returnData !== "0x" ? c.returnData : undefined));

const balanceOf = (token: Address, who: Address): Tx => ({
  to: token,
  data: encodeFunctionData({ abi: ABI.erc20, functionName: "balanceOf", args: [who] }),
});
const ethBalance = (who: Address): Tx => ({
  to: ADDR.multicall3,
  data: encodeFunctionData({ abi: ABI.multicall3, functionName: "getEthBalance", args: [who] }),
});
const uint = (data: Hex) => decodeFunctionResult({ abi: ABI.erc20, functionName: "balanceOf", data });

/**
 * Buys `ethIn` worth of the token, approves it, and sells all of it back, in one simulated block
 * `offset` blocks after the pin. Nothing is signed and nothing is sent: eth_simulateV1 runs it on a copy of the state.
 */
export async function roundTrip(
  rpc: RpcPool,
  launch: Launch,
  pin: Pin,
  offset: number,
  ethIn: bigint,
): Promise<Fact<RoundTrip | RoundTripRevert>> {
  const route = routeFor(launch);
  if (!route.ok) return unknown(route.reason);
  const token = launch.token!;
  const tester = testerFor(offset);
  try {
    // Pass 1: buy only, to learn how many tokens arrive (a token may take a fee on transfer).
    const probe = await simulate(rpc, pin, offset, tester, [route.buy(ethIn), balanceOf(token, tester)]);
    const [buy1, bal1] = probe.calls;
    if (!ok(buy1)) return reverted({ offset, block: probe.block, step: "buy", reason: why(buy1) }, "The buy reverted.", probe.source);
    const received = ok(bal1) ? uint(bal1.returnData) : 0n;
    if (received === 0n)
      return reverted({ offset, block: probe.block, step: "buy", reason: "the buy succeeded but no tokens arrived" }, "No tokens arrived.", probe.source);

    // Pass 2: the full round trip, selling exactly what arrived.
    const [approve1, approve2] = approvals(token);
    const run = await simulate(rpc, pin, offset, tester, [route.buy(ethIn), approve1, approve2, route.sell(received), ethBalance(tester)]);
    const [buy, a1, a2, sell, bal] = run.calls;
    const block = run.block;
    if (!ok(buy)) return reverted({ offset, block, step: "buy", reason: why(buy) }, "The buy reverted.", run.source);
    if (!ok(a1) || !ok(a2))
      return reverted({ offset, block, step: "approve", reason: why(ok(a1) ? a2 : a1), tokensReceived: received }, "The approval reverted.", run.source);
    if (!ok(sell))
      return reverted({ offset, block, step: "sell", reason: why(sell), tokensReceived: received }, "The sell reverted.", run.source);

    const finalEth = decodeFunctionResult({ abi: ABI.multicall3, functionName: "getEthBalance", data: bal.returnData });
    const ethBack = finalEth - (START_BALANCE - ethIn);
    const lossBps = Number(((ethIn - ethBack) * 10_000n) / ethIn);
    return read(
      {
        offset,
        block,
        ethIn,
        tokensReceived: received,
        ethBack,
        lossBps,
        buyGas: BigInt(buy.gasUsed),
        sellGas: BigInt(sell.gasUsed),
        otherRecipients: otherRecipients([buy, sell], token, tester, launch),
      },
      run.source,
    );
  } catch (e) {
    if (e instanceof RpcUnavailable) return unknown("No RPC could run eth_simulateV1 for this block.");
    if (e instanceof RpcError) return unknown(`The simulation request failed: ${e.message}`, e.source);
    return unknown(`The simulation could not run: ${(e as Error).message}`);
  }
}

/** Token or ETH that moved to anyone other than the trader, the router, Permit2, WETH or the pool during the trade. */
export function otherRecipients(calls: SimCall[], token: Address, tester: Address, launch: Launch) {
  const known = new Set(
    [tester, ADDR.universalRouter, ADDR.poolManager, ADDR.permit2, ADDR.weth, launch.pool ?? ADDR.poolManager].map((a) => a.toLowerCase()),
  );
  const totals = new Map<string, { address: Address; asset: "ETH" | "token"; amount: bigint }>();
  for (const c of calls) {
    for (const log of c.logs ?? []) {
      if (log.topics[0] !== TRANSFER || log.topics.length < 3) continue;
      const src = log.address.toLowerCase();
      const asset = src === ETH_PSEUDO ? "ETH" : src === token.toLowerCase() ? "token" : null;
      if (!asset) continue;
      const to = getAddress(`0x${log.topics[2].slice(-40)}`);
      if (known.has(to.toLowerCase()) || BigInt(to) === 0n) continue;
      const key = `${asset}:${to}`;
      const prev = totals.get(key);
      const amount = BigInt(log.data);
      totals.set(key, { address: to, asset, amount: (prev?.amount ?? 0n) + amount });
    }
  }
  return [...totals.values()];
}

/** Round trips at the pinned block and 5, 10 and 20 blocks later, so a fee that changes over time shows up. */
export const OFFSETS = [0, 5, 10, 20] as const;

export async function sellPath(rpc: RpcPool, launch: Launch, pin: Pin, ethIn: bigint) {
  const facts: Record<string, Fact<RoundTrip | RoundTripRevert>> = {};
  for (const o of OFFSETS) facts[`sell.n+${o}`] = await roundTrip(rpc, launch, pin, o, ethIn);
  return facts;
}
