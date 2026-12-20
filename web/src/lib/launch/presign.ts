// Pre-sign check for HEXTRACE Launch. Before the creator signs, the exact launch transaction runs on a copy of
// Ethereum's current state through eth_simulateV1 (the node's own simulator), followed by what the first users would
// do: a test buy and sell for an instant launch, a test bid and its refund for a sale. Nothing is signed or sent; it
// runs from the visitor's browser against the public RPC. A step the simulator could not run is "unknown", never "fail".
// No React or wallet code here, so scripts/presign-check.ts can run the same check from node.
import {
  decodeErrorResult,
  decodeEventLog,
  decodeFunctionResult,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  keccak256,
  maxUint256,
  parseAbi,
  toEventSelector,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { auctionAbi, ccaFactoryAbi, instantAbi, stateViewAbi, strategyAbi, tokenAbi } from "./abi.ts";
import { BURN, CREATE2_DEPLOYER, INSTANT, OWN, RULES, UNISWAP, ZERO, same, short } from "./config.ts";
import type { LaunchPlan } from "./plan.ts";
import { fmtEth, fmtPrice, fmtToken, toTick } from "./price.ts";

export type PreState = "ok" | "fail" | "unknown";
export type PreItem = { id: string; label: string; state: PreState; detail: string };
export type PreSign = {
  /** The block the simulation started from (the chain head when the check ran). */
  block: bigint;
  items: PreItem[];
  /** The launch transaction itself ran without reverting. */
  launchOk: boolean;
  /** HEXTRACE's own contracts were not on this network yet, so the check deployed them inside the simulation first. */
  withSetup: boolean;
};
export type PreSignInput = { creator: Address; token: Address; symbol: string; data: Hex } & (
  { mode: "instant" } | { mode: "sale"; plan: LaunchPlan }
);

/** Same size as the test trade in every HEXTRACE report. */
export const TEST_BUY = 5n * 10n ** 16n;
export const TEST_BID = 10n ** 16n;
/** A made-up trader with 100 ETH that exists only inside the simulation. "7e57" reads as "test". */
const TESTER = getAddress(`0x7e57${"0".repeat(35)}1`);
const FUND = 100n * 10n ** 18n;
/** Nodes simulate at most 256 blocks per request; stay under it. */
export const REACH = 250n;
/** eth_simulateV1 with traceTransfers reports plain ETH movements as logs from this address. */
const ETH_PSEUDO = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
const TRANSFER = toEventSelector("event Transfer(address indexed from, address indexed to, uint256 value)");

// ---------- the simulator ----------

type Call = { from: Address; to: Address; data: Hex; value?: bigint };
type Log = { address: Address; topics: Hex[]; data: Hex };
type SimCall = { status: Hex; returnData: Hex; gasUsed: Hex; logs?: Log[]; error?: { message?: string; data?: Hex } };
type SimBlock = { number: Hex; calls: SimCall[] };
/** One simulated block: `at` jumps ahead to that block number (the blocks in between are empty). */
type Step = { at?: bigint; calls: Call[] };
type Base = { number: bigint; timestamp: bigint; baseFee: bigint };

async function simulate(c: PublicClient, base: Base, steps: Step[]): Promise<SimCall[][]> {
  const numbers: bigint[] = [];
  for (const s of steps) numbers.push(s.at ?? (numbers.at(-1) ?? base.number) + 1n);
  const params = {
    blockStateCalls: steps.map((s, i) => ({
      blockOverrides: { number: toHex(numbers[i]), time: toHex(base.timestamp + 12n * (numbers[i] - base.number)) },
      ...(i === 0 ? { stateOverrides: { [TESTER]: { balance: toHex(FUND) } } } : {}),
      calls: s.calls.map((x) => ({ from: x.from, to: x.to, data: x.data, ...(x.value ? { value: toHex(x.value) } : {}) })),
    })),
    validation: false,
    traceTransfers: true,
  };
  const request = c.request as unknown as (a: { method: string; params: unknown[] }) => Promise<SimBlock[]>;
  const out = await request({ method: "eth_simulateV1", params: [params, toHex(base.number)] });
  // The answer also holds the empty blocks the node filled in; keep the ones asked for.
  return numbers.map((n) => out.find((b) => BigInt(b.number) === n)?.calls ?? []);
}

const ok = (x?: SimCall) => !!x && BigInt(x.status) === 1n;
const read = (to: Address, data: Hex): Call => ({ from: TESTER, to, data });
const topicAddr = (t: Hex) => getAddress(`0x${t.slice(-40)}`);

const ERRORS = parseAbi([
  "error Error(string)",
  "error Panic(uint256)",
  "error ExecutionFailed(uint256 commandIndex, bytes message)",
  "error WrappedError(address target, bytes4 selector, bytes reason, bytes details)",
  "error V4TooLittleReceived(uint256 minAmountOutReceived, uint256 amountReceived)",
  "error InsufficientETH()",
  "error InsufficientToken()",
  "error DeltaNotNegative(address currency)",
]);
const PLAIN: Record<string, string> = {
  AuctionNotStarted: "the sale has not opened",
  AuctionIsOver: "the sale has ended",
  AuctionIsNotOver: "the sale is still running",
  BidMustBeAboveClearingPrice: "the bid's max price is not above the current price",
  BidAmountTooSmall: "the bid is too small",
  MigrationNotYetAllowed: "too early to create the pool",
  InitializerNotRegistered: "the sale is not registered with the pool step",
};

/** Turns revert data into a short reason, unwrapping the Universal Router's nested errors. */
function describe(data: Hex | undefined, depth = 0): string {
  if (!data || data === "0x") return "reverted without a reason";
  try {
    const d = decodeErrorResult({ abi: [...ERRORS, ...auctionAbi, ...strategyAbi], data });
    if (d.errorName === "Error") return `"${d.args?.[0]}"`;
    if (d.errorName === "Panic") return `panic 0x${(d.args?.[0] as bigint).toString(16)}`;
    if (d.errorName === "ExecutionFailed" && depth < 4) return describe(d.args?.[1] as Hex, depth + 1);
    if (d.errorName === "WrappedError" && depth < 4) return describe(d.args?.[2] as Hex, depth + 1);
    return PLAIN[d.errorName] ?? d.errorName;
  } catch {
    return `error ${data.slice(0, 10)}`;
  }
}
const reason = (x?: SimCall) => (x ? describe(x.error?.data ?? (x.returnData !== "0x" ? x.returnData : undefined)) : "did not run");

/** Net token balances made by the launch: the token is new, so every one of its transfers is in these logs. */
function holders(logs: Log[], token: Address) {
  const m = new Map<Address, bigint>();
  for (const l of logs) {
    if (!same(l.address, token) || l.topics[0] !== TRANSFER || l.topics.length !== 3) continue;
    const from = topicAddr(l.topics[1]);
    const to = topicAddr(l.topics[2]);
    const v = BigInt(l.data);
    if (from !== ZERO) m.set(from, (m.get(from) ?? 0n) - v);
    m.set(to, (m.get(to) ?? 0n) + v);
  }
  return [...m].filter(([, v]) => v > 0n).map(([address, amount]) => ({ address, amount }));
}

/** LP NFTs the PositionManager minted in these logs, with who holds each at the end (the last transfer wins). */
function lpMints(logs: Log[]) {
  const owner = new Map<bigint, Address>();
  for (const l of logs) {
    if (!same(l.address, UNISWAP.positionManager) || l.topics[0] !== TRANSFER || l.topics.length !== 4) continue;
    const id = BigInt(l.topics[3]);
    if (BigInt(l.topics[1]) === 0n || owner.has(id)) owner.set(id, topicAddr(l.topics[2]));
  }
  return [...owner].map(([id, to]) => ({ id, to }));
}

/** ETH or token that went to anyone other than the trader, the router, Permit2 or the pool during a trade. */
function otherRecipients(calls: SimCall[], token: Address) {
  const known = new Set([TESTER, UNISWAP.universalRouter, UNISWAP.poolManager, UNISWAP.permit2].map((a) => a.toLowerCase()));
  const out = new Map<string, { address: Address; asset: string; amount: bigint }>();
  for (const x of calls)
    for (const l of x.logs ?? []) {
      if (l.topics[0] !== TRANSFER || l.topics.length !== 3) continue;
      const asset = l.address.toLowerCase() === ETH_PSEUDO ? "ETH" : same(l.address, token) ? "token" : null;
      const to = topicAddr(l.topics[2]);
      if (!asset || known.has(to.toLowerCase()) || to === ZERO) continue;
      const k = `${asset}:${to}`;
      out.set(k, { address: to, asset, amount: (out.get(k)?.amount ?? 0n) + BigInt(l.data) });
    }
  return [...out.values()];
}

// ---------- Universal Router: the buy and sell a normal user sends ----------

const routerAbi = parseAbi(["function execute(bytes commands, bytes[] inputs) payable"]);
const permit2Abi = parseAbi(["function approve(address token, address spender, uint160 amount, uint48 expiration)"]);
const erc20Abi = parseAbi(["function approve(address spender, uint256 amount) returns (bool)"]);
const multicallAbi = parseAbi(["function getEthBalance(address addr) view returns (uint256 balance)"]);
const KEY = {
  type: "tuple",
  components: [
    { name: "currency0", type: "address" },
    { name: "currency1", type: "address" },
    { name: "fee", type: "uint24" },
    { name: "tickSpacing", type: "int24" },
    { name: "hooks", type: "address" },
  ],
} as const;
type Key = { currency0: Address; currency1: Address; fee: number; tickSpacing: number; hooks: Address };

/** V4_SWAP (0x10) with SWAP_EXACT_IN_SINGLE (0x06), SETTLE_ALL (0x0c), TAKE_ALL (0x0f). */
function swap(key: Key, zeroForOne: boolean, amountIn: bigint): Call {
  const actions: Hex = "0x060c0f";
  const params = [
    encodeAbiParameters(
      [
        {
          type: "tuple",
          components: [
            { name: "poolKey", ...KEY },
            { name: "zeroForOne", type: "bool" },
            { name: "amountIn", type: "uint128" },
            { name: "amountOutMinimum", type: "uint128" },
            { name: "hookData", type: "bytes" },
          ],
        },
      ],
      [{ poolKey: key, zeroForOne, amountIn, amountOutMinimum: 0n, hookData: "0x" }],
    ),
    encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [zeroForOne ? key.currency0 : key.currency1, amountIn]),
    encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [zeroForOne ? key.currency1 : key.currency0, 0n]),
  ];
  const input = encodeAbiParameters([{ type: "bytes" }, { type: "bytes[]" }], [actions, params]);
  return {
    from: TESTER,
    to: UNISWAP.universalRouter,
    data: encodeFunctionData({ abi: routerAbi, functionName: "execute", args: ["0x10", [input]] }),
    ...(zeroForOne ? { value: amountIn } : {}),
  };
}

const approvals = (token: Address): Call[] => [
  { from: TESTER, to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [UNISWAP.permit2, maxUint256] }) },
  {
    from: TESTER,
    to: UNISWAP.permit2,
    data: encodeFunctionData({
      abi: permit2Abi,
      functionName: "approve",
      args: [token, UNISWAP.universalRouter, (1n << 160n) - 1n, Number((1n << 48n) - 1n)],
    }),
  },
];
const ethBalance = (who: Address) => read(UNISWAP.multicall3, encodeFunctionData({ abi: multicallAbi, functionName: "getEthBalance", args: [who] }));
const tokenBalance = (token: Address, who: Address) => read(token, encodeFunctionData({ abi: tokenAbi, functionName: "balanceOf", args: [who] }));
const uint = (x: SimCall) => (ok(x) && x.returnData.length >= 66 ? BigInt(x.returnData.slice(0, 66)) : 0n);

// ---------- the check ----------

/** HEXTRACE's three contracts, deployed inside the simulation when they are not on the network yet. */
async function setup(c: PublicClient): Promise<Call[]> {
  const out: Call[] = [];
  for (const own of [OWN.vault, OWN.feeSplitter, OWN.instant]) {
    const code = await c.getCode({ address: own.address });
    if (!code || code === "0x") out.push({ from: TESTER, to: CREATE2_DEPLOYER, data: own.deployData });
  }
  return out;
}

async function cost(c: PublicClient, base: Base, creator: Address, gas: bigint): Promise<PreItem> {
  const label = "Your wallet can pay the gas";
  try {
    const [balance, fees] = await Promise.all([c.getBalance({ address: creator }), c.estimateFeesPerGas()]);
    // The app sends the launch with 50% more gas than estimated (actions.ts), so the wallet reserves that much.
    const limit = (gas * 3n) / 2n;
    const reserve = limit * fees.maxFeePerGas;
    const likely = gas * (base.baseFee + fees.maxPriorityFeePerGas);
    if (balance >= reserve)
      return {
        id: "cost",
        label,
        state: "ok",
        detail: `About ${fmtEth(likely, 5)} ETH at today's gas price. Your wallet holds ${fmtEth(balance, 4)} ETH.`,
      };
    return {
      id: "cost",
      label,
      state: "fail",
      detail: `Your wallet holds ${fmtEth(balance, 5)} ETH. The wallet will ask to reserve up to ${fmtEth(reserve, 5)} ETH (about ${fmtEth(likely, 5)} ETH is actually spent).`,
    };
  } catch {
    return { id: "cost", label, state: "unknown", detail: "Could not read the wallet balance or the gas price." };
  }
}

const unknownAll = (msg: string, block = 0n): PreSign => ({
  block,
  launchOk: false,
  withSetup: false,
  items: [{ id: "launch", label: "The launch transaction runs", state: "unknown", detail: msg }],
});

export async function preSign(c: PublicClient, input: PreSignInput): Promise<PreSign> {
  let base: Base;
  let prelude: Call[];
  try {
    const head = await c.getBlock({ blockTag: "latest" });
    base = { number: head.number, timestamp: head.timestamp, baseFee: head.baseFeePerGas ?? 0n };
    prelude = await setup(c);
  } catch {
    return unknownAll("Could not reach the network to run the check.");
  }
  try {
    return input.mode === "instant" ? await instant(c, base, prelude, input) : await sale(c, base, prelude, input);
  } catch (e) {
    const m = (e as { shortMessage?: string; message?: string }).shortMessage ?? (e as Error).message ?? "";
    return unknownAll(`The node could not run the simulation${m ? ` (${m.slice(0, 120)})` : ""}.`, base.number);
  }
}

async function instant(c: PublicClient, base: Base, prelude: Call[], i: PreSignInput & { mode: "instant" }): Promise<PreSign> {
  const { creator, token, symbol } = i;
  const launchTx: Call = { from: creator, to: UNISWAP.launcher, data: i.data };
  const key: Key = { currency0: ZERO, currency1: token, fee: INSTANT.lpFee, tickSpacing: INSTANT.tickSpacing, hooks: ZERO };
  const poolId = keccak256(encodeAbiParameters([KEY], [key]));
  const slot0 = read(UNISWAP.stateView, encodeFunctionData({ abi: stateViewAbi, functionName: "getSlot0", args: [poolId] }));

  // Pass 1: the launch, then a buy, to learn how many tokens a buyer receives.
  const [b1, b2] = await simulate(c, base, [
    { calls: [...prelude, launchTx] },
    { calls: [slot0, swap(key, true, TEST_BUY), tokenBalance(token, TESTER)] },
  ]);
  const launch = b1[prelude.length];
  const res: PreSign = { block: base.number, launchOk: ok(launch), withSetup: prelude.length > 0, items: [] };
  const add = (id: string, label: string, state: PreState, detail: string) => res.items.push({ id, label, state, detail });
  if (prelude.length && !b1.slice(0, prelude.length).every(ok))
    return unknownAll("HEXTRACE's contracts could not be set up inside the simulation.", base.number);
  if (!ok(launch)) {
    add(
      "launch",
      "The launch transaction runs",
      "fail",
      `It reverts: ${reason(launch)}. Nothing would be launched, and the wallet would still charge gas.`,
    );
    return res;
  }
  const gas = BigInt(launch.gasUsed);
  add("launch", "The launch transaction runs", "ok", `It goes through and uses ${gas.toLocaleString("en-US")} gas.`);
  res.items.push(await cost(c, base, creator, gas));

  // Where the supply went.
  const logs = launch.logs ?? [];
  const held = holders(logs, token);
  const inPool = held.find((h) => same(h.address, UNISWAP.poolManager))?.amount ?? 0n;
  const toYou = held.find((h) => same(h.address, creator))?.amount ?? 0n;
  // The strategy burns the rounding left over when the supply is turned into liquidity: a speck, never a share.
  const burned = held.find((h) => same(h.address, BURN))?.amount ?? 0n;
  const others = held.filter((h) => !same(h.address, UNISWAP.poolManager) && !same(h.address, creator) && !same(h.address, BURN));
  add(
    "supply",
    "The whole supply goes into the pool",
    toYou === 0n && others.length === 0 && burned * 1_000_000n <= INSTANT.supply ? "ok" : "fail",
    `${fmtToken(inPool + burned)} ${symbol} into the Uniswap pool` +
      (burned ? ` (a rounding remainder of ${fmtToken(burned)} is burned)` : "") +
      `, ${fmtToken(toYou)} to you` +
      (others.length ? `, ${others.map((o) => `${fmtToken(o.amount)} to ${short(o.address)}`).join(", ")}.` : ", none to anyone else."),
  );

  // Who holds the LP position.
  const lp = lpMints(logs);
  add(
    "lp",
    "The LP position is locked",
    lp.length > 0 && lp.every((m) => same(m.to, OWN.feeSplitter.address)) ? "ok" : lp.length ? "fail" : "unknown",
    lp.length
      ? lp
          .map(
            (m) =>
              `Position #${m.id.toLocaleString("en-US")} goes to ${same(m.to, OWN.feeSplitter.address) ? "the FeeSplitter, which has no function to withdraw it" : short(m.to)}`,
          )
          .join(". ") + "."
      : "No LP position was minted in the launch.",
  );

  // The pool and its opening price.
  const ev = logs
    .filter((l) => same(l.address, OWN.instant.address))
    .map((l) => {
      try {
        return decodeEventLog({ abi: instantAbi, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
      } catch {
        return null;
      }
    })
    .find((e) => e?.eventName === "TokenLaunched");
  const k = ev?.eventName === "TokenLaunched" ? (ev.args.key as Key) : null;
  const tick = ok(b2[0]) ? Number(decodeFunctionResult({ abi: stateViewAbi, functionName: "getSlot0", data: b2[0].returnData })[1]) : null;
  const keyOk =
    !!k &&
    same(k.currency0, ZERO) &&
    same(k.currency1, token) &&
    k.fee === INSTANT.lpFee &&
    k.tickSpacing === INSTANT.tickSpacing &&
    same(k.hooks, ZERO);
  add(
    "pool",
    "The pool opens with the fixed settings",
    !k || tick === null ? "unknown" : keyOk && tick === INSTANT.initialTick ? "ok" : "fail",
    k
      ? `ETH/${symbol}, ${k.fee / 10_000}% fee, ${same(k.hooks, ZERO) ? "no hook" : `hook ${short(k.hooks)}`}, opening at tick ${tick?.toLocaleString("en-US") ?? "?"}.`
      : "The launch did not report a pool.",
  );

  // The test trade.
  const [, buy1, bal1] = b2;
  const label = `A ${fmtEth(TEST_BUY, 2)} ETH buy and sell`;
  if (!ok(buy1)) {
    add("trade", label, "fail", `The buy reverts: ${reason(buy1)}.`);
    return res;
  }
  const received = uint(bal1);
  if (received === 0n) {
    add("trade", label, "fail", "The buy went through but no tokens arrived.");
    return res;
  }
  // Pass 2: the same launch and buy, then approve and sell exactly what arrived.
  const [, r2] = await simulate(c, base, [
    { calls: [...prelude, launchTx] },
    { calls: [swap(key, true, TEST_BUY), ...approvals(token), swap(key, false, received), ethBalance(TESTER)] },
  ]);
  const [buy, a1, a2, sell, bal] = r2;
  if (!ok(buy) || !ok(a1) || !ok(a2) || !ok(sell)) {
    const step = !ok(buy) ? "buy" : !ok(sell) ? "sell" : "approval";
    add(
      "trade",
      label,
      "fail",
      `The ${step} reverts: ${reason(!ok(buy) ? buy : !ok(sell) ? sell : !ok(a1) ? a1 : a2)}. Bought ${fmtToken(received)} ${symbol}.`,
    );
    return res;
  }
  const back = uint(bal) - (FUND - TEST_BUY);
  const loss = Number(((TEST_BUY - back) * 10_000n) / TEST_BUY);
  add(
    "trade",
    label,
    "ok",
    `Bought ${fmtToken(received)} ${symbol}, sold them back for ${fmtEth(back, 5)} ETH: ${(loss / 100).toFixed(2)}% lost to the pool fee (twice) and price impact.`,
  );
  const paid = otherRecipients([buy, sell], token);
  add(
    "others",
    "Nobody else is paid in a trade",
    paid.length ? "fail" : "ok",
    paid.length
      ? `During the test trade, ${paid.map((p) => `${p.asset === "ETH" ? `${fmtEth(p.amount, 6)} ETH` : `${fmtToken(p.amount)} ${symbol}`} went to ${short(p.address)}`).join("; ")}.`
      : "In the test trade, ETH and tokens moved only between the trader, the router and the pool. The 0.25% fee stays in the pool for your LP position.",
  );
  return res;
}

async function sale(c: PublicClient, base: Base, prelude: Call[], i: PreSignInput & { mode: "sale" }): Promise<PreSign> {
  const { creator, token, symbol, plan: p } = i;
  const launchTx: Call = { from: creator, to: UNISWAP.launcher, data: i.data };

  // Pass 1: the launch alone, to learn the sale's address.
  const [b1] = await simulate(c, base, [{ calls: [...prelude, launchTx] }]);
  const launch = b1[prelude.length];
  const res: PreSign = { block: base.number, launchOk: ok(launch), withSetup: prelude.length > 0, items: [] };
  const add = (id: string, label: string, state: PreState, detail: string) => res.items.push({ id, label, state, detail });
  if (prelude.length && !b1.slice(0, prelude.length).every(ok))
    return unknownAll("HEXTRACE's contracts could not be set up inside the simulation.", base.number);
  if (!ok(launch)) {
    add(
      "launch",
      "The launch transaction runs",
      "fail",
      `It reverts: ${reason(launch)}. Nothing would be launched, and the wallet would still charge gas.`,
    );
    return res;
  }
  const gas = BigInt(launch.gasUsed);
  add("launch", "The launch transaction runs", "ok", `It goes through and uses ${gas.toLocaleString("en-US")} gas.`);
  res.items.push(await cost(c, base, creator, gas));

  const logs = launch.logs ?? [];
  const created = logs
    .filter((l) => same(l.address, UNISWAP.ccaFactory))
    .map((l) => {
      try {
        return decodeEventLog({ abi: ccaFactoryAbi, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
      } catch {
        return null;
      }
    })
    .find((e) => e?.eventName === "AuctionCreated");
  const auction = created ? (created.args.auction as Address) : null;
  if (!auction) {
    add("sale", "The sale is created", "fail", "The launch went through but no sale was created.");
    return res;
  }

  // Where the supply went.
  const held = holders(logs, token);
  const inSale = held.find((h) => same(h.address, auction))?.amount ?? 0n;
  const forPool = held.find((h) => same(h.address, UNISWAP.lbpStrategy))?.amount ?? 0n;
  const toYou = held.find((h) => same(h.address, creator))?.amount ?? 0n;
  const others = held.filter((h) => !same(h.address, auction) && !same(h.address, UNISWAP.lbpStrategy) && !same(h.address, creator));
  add(
    "supply",
    "The supply is split as shown",
    inSale === p.auctionSupply && forPool === p.lpReserve && toYou === 0n && others.length === 0 ? "ok" : "fail",
    `${fmtToken(inSale)} ${symbol} into the sale, ${fmtToken(forPool)} kept for the pool, ${fmtToken(toYou)} to you` +
      (others.length ? `, ${others.map((o) => `${fmtToken(o.amount)} to ${short(o.address)}`).join(", ")}.` : ", none anywhere else."),
  );

  // Pass 2: the launch again, read the sale back, then a test bid when it opens and its refund after the end.
  const ar = (fn: "startBlock" | "endBlock" | "claimBlock" | "floorPrice" | "tickSpacing" | "totalSupply" | "tokensRecipient" | "fundsRecipient") =>
    read(auction, encodeFunctionData({ abi: auctionAbi, functionName: fn }));
  const reads = [
    ar("startBlock"),
    ar("endBlock"),
    ar("claimBlock"),
    ar("floorPrice"),
    ar("tickSpacing"),
    ar("totalSupply"),
    ar("tokensRecipient"),
    ar("fundsRecipient"),
    read(UNISWAP.lbpStrategy, encodeFunctionData({ abi: strategyAbi, functionName: "initializers", args: [auction] })),
  ];
  const bidAt = p.startBlock > base.number + 2n ? p.startBlock : base.number + 3n;
  const exitAt = p.endBlock + 1n;
  const canBid = bidAt - base.number <= REACH;
  const canExit = canBid && exitAt - base.number <= REACH && p.minRaise > TEST_BID;
  const maxPrice = toTick(p.floorQ96 * 2n, p.floorQ96, p.tickSpacing);
  const bidTx: Call = {
    from: TESTER,
    to: auction,
    data: encodeFunctionData({ abi: auctionAbi, functionName: "submitBid", args: [maxPrice, TEST_BID, TESTER, "0x"] }),
    value: TEST_BID,
  };
  const steps: Step[] = [{ calls: [...prelude, launchTx] }, { calls: reads }];
  if (canBid) steps.push({ at: bidAt, calls: [bidTx] });
  const run = await simulate(c, base, steps);
  const r = run[1];
  const dec = <T>(fn: string, x: SimCall) =>
    ok(x) ? (decodeFunctionResult({ abi: auctionAbi, functionName: fn as never, data: x.returnData }) as T) : undefined;
  const got = {
    start: dec<bigint>("startBlock", r[0]),
    end: dec<bigint>("endBlock", r[1]),
    claim: dec<bigint>("claimBlock", r[2]),
    floor: dec<bigint>("floorPrice", r[3]),
    spacing: dec<bigint>("tickSpacing", r[4]),
    supply: dec<bigint>("totalSupply", r[5]),
    unsoldTo: dec<Address>("tokensRecipient", r[6]),
    fundsTo: dec<Address>("fundsRecipient", r[7]),
  };
  const settingsOk =
    got.start === p.startBlock &&
    got.end === p.endBlock &&
    got.claim === p.claimBlock &&
    got.floor === p.floorQ96 &&
    got.spacing === p.tickSpacing &&
    got.supply === p.auctionSupply &&
    same(got.unsoldTo, BURN) &&
    same(got.fundsTo, UNISWAP.lbpStrategy);
  add(
    "sale",
    "The sale reads back as set",
    got.start === undefined ? "unknown" : settingsOk ? "ok" : "fail",
    got.start === undefined
      ? "The sale's settings could not be read back."
      : `Opens at block ${p.startBlock.toLocaleString("en-US")}, ends at ${p.endBlock.toLocaleString("en-US")}, starting price ${fmtPrice(p.floorQ96)} ETH. Unsold tokens go to the burn address.` +
          (settingsOk ? "" : " One or more values differ from the form."),
  );

  const m = ok(r[8])
    ? (decodeFunctionResult({ abi: strategyAbi, functionName: "initializers", data: r[8].returnData }) as {
        migrationBlock: bigint;
        reservedTokenAmountForLP: bigint;
        recipient: Address;
        positionRecipient: Address;
        poolParameters: { fee: number; tickSpacing: number; hook: Address };
      })
    : null;
  const poolOk =
    !!m &&
    m.migrationBlock === p.migrationBlock &&
    m.reservedTokenAmountForLP === p.lpReserve &&
    same(m.recipient, creator) &&
    same(m.positionRecipient, OWN.feeSplitter.address) &&
    m.poolParameters.fee === RULES.poolFee &&
    m.poolParameters.tickSpacing === RULES.poolTickSpacing &&
    same(m.poolParameters.hook, ZERO);
  add(
    "pool",
    "The pool step is set",
    !m ? "unknown" : poolOk ? "ok" : "fail",
    !m
      ? "The pool step's settings could not be read back."
      : `If the target is reached, a ${RULES.poolFee / 10_000}% pool with no hook is made from block ${m.migrationBlock.toLocaleString("en-US")}; its LP goes to ${same(m.positionRecipient, OWN.feeSplitter.address) ? "the FeeSplitter (locked)" : short(m.positionRecipient)}. If the pool cannot be made, only ${same(m.recipient, creator) ? "your wallet" : short(m.recipient)} can recover the ETH.`,
  );

  // The test bid, and its refund.
  const bidLabel = `A ${fmtEth(TEST_BID, 2)} ETH bid`;
  if (!canBid) {
    add(
      "bid",
      bidLabel,
      "unknown",
      `Not tested: the sale opens ${(p.startBlock - base.number).toLocaleString("en-US")} blocks from now, and the simulator looks at most ${REACH} blocks (about 50 min) ahead.`,
    );
    return res;
  }
  const bid = run[2]?.[0];
  if (!ok(bid)) {
    add("bid", bidLabel, "fail", `A bid at twice the starting price reverts when the sale opens: ${reason(bid)}.`);
    return res;
  }
  add("bid", bidLabel, "ok", `A bid at twice the starting price is accepted at block ${bidAt.toLocaleString("en-US")}, when the sale opens.`);

  const refundLabel = "A missed target refunds in full";
  if (!canExit) {
    add(
      "refund",
      refundLabel,
      "unknown",
      p.minRaise <= TEST_BID
        ? "Not tested: the target is no larger than the test bid."
        : `Not tested: the sale ends ${(p.endBlock - base.number).toLocaleString("en-US")} blocks from now, past the ${REACH}-block reach of the simulator.`,
    );
    return res;
  }
  const bidId = uint(bid);
  const exit: Call = { from: TESTER, to: auction, data: encodeFunctionData({ abi: auctionAbi, functionName: "exitBid", args: [bidId] }) };
  const run2 = await simulate(c, base, [...steps, { at: exitAt, calls: [exit, ethBalance(TESTER)] }]);
  const [ex, bal] = run2[3] ?? [];
  if (!ok(ex)) {
    add("refund", refundLabel, "fail", `With only the test bid, the target is missed, and taking the bid back after the end reverts: ${reason(ex)}.`);
    return res;
  }
  const back = uint(bal) - (FUND - TEST_BID);
  add(
    "refund",
    refundLabel,
    back === TEST_BID ? "ok" : "fail",
    `With only the test bid the target is missed; after the end the bidder takes back ${fmtEth(back, 5)} of ${fmtEth(TEST_BID, 2)} ETH.`,
  );
  return res;
}
