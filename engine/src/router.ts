import { type Address, type Hex, encodeAbiParameters, encodeFunctionData, encodePacked, maxUint256, parseAbi, toHex } from "viem";
import { ADDR, NATIVE } from "./addresses.ts";
import type { Launch, PoolKey } from "./types.ts";

// Universal Router command bytes (universal-router Commands.sol) and v4 router actions (v4-periphery Actions.sol).
export const CMD = { V3_SWAP_EXACT_IN: 0x00, V2_SWAP_EXACT_IN: 0x08, WRAP_ETH: 0x0b, UNWRAP_WETH: 0x0c, V4_SWAP: 0x10 } as const;
export const ACT = { SWAP_EXACT_IN_SINGLE: 0x06, SETTLE_ALL: 0x0c, TAKE_ALL: 0x0f } as const;
/** Universal Router address placeholders: the caller, and the router itself. */
export const MSG_SENDER: Address = "0x0000000000000000000000000000000000000001";
export const ADDRESS_THIS: Address = "0x0000000000000000000000000000000000000002";

export const ABI = {
  router: parseAbi(["function execute(bytes commands, bytes[] inputs) payable"]),
  erc20: parseAbi([
    "function approve(address spender, uint256 amount) returns (bool)",
    "function balanceOf(address owner) view returns (uint256)",
    "function totalSupply() view returns (uint256)",
    "function decimals() view returns (uint8)",
    "function symbol() view returns (string)",
    "function name() view returns (string)",
    "function owner() view returns (address)",
    "event Transfer(address indexed from, address indexed to, uint256 value)",
  ]),
  permit2: parseAbi(["function approve(address token, address spender, uint160 amount, uint48 expiration)"]),
  multicall3: parseAbi(["function getEthBalance(address addr) view returns (uint256 balance)"]),
};

const POOL_KEY = {
  type: "tuple",
  components: [
    { name: "currency0", type: "address" },
    { name: "currency1", type: "address" },
    { name: "fee", type: "uint24" },
    { name: "tickSpacing", type: "int24" },
    { name: "hooks", type: "address" },
  ],
} as const;

// v4-periphery IV4Router.ExactInputSingleParams
const EXACT_IN_SINGLE = [
  {
    type: "tuple",
    components: [
      { name: "poolKey", ...POOL_KEY },
      { name: "zeroForOne", type: "bool" },
      { name: "amountIn", type: "uint128" },
      { name: "amountOutMinimum", type: "uint128" },
      { name: "hookData", type: "bytes" },
    ],
  },
] as const;

const CURRENCY_AMOUNT = [{ type: "address" }, { type: "uint256" }] as const;

/** One V4_SWAP input: exact-in single-pool swap, pay everything owed, take everything due. */
export function encodeV4Swap(key: PoolKey, zeroForOne: boolean, amountIn: bigint): Hex {
  const payCurrency = zeroForOne ? key.currency0 : key.currency1;
  const takeCurrency = zeroForOne ? key.currency1 : key.currency0;
  const actions = toHex(new Uint8Array([ACT.SWAP_EXACT_IN_SINGLE, ACT.SETTLE_ALL, ACT.TAKE_ALL]));
  const params = [
    encodeAbiParameters(EXACT_IN_SINGLE, [{ poolKey: key, zeroForOne, amountIn, amountOutMinimum: 0n, hookData: "0x" }]),
    encodeAbiParameters(CURRENCY_AMOUNT, [payCurrency, amountIn]),
    encodeAbiParameters(CURRENCY_AMOUNT, [takeCurrency, 0n]),
  ];
  return encodeAbiParameters([{ type: "bytes" }, { type: "bytes[]" }], [actions, params]);
}

const encodeV2 = (recipient: Address, amountIn: bigint, path: Address[], payerIsUser: boolean) =>
  encodeAbiParameters(
    [{ type: "address" }, { type: "uint256" }, { type: "uint256" }, { type: "address[]" }, { type: "bool" }],
    [recipient, amountIn, 0n, path, payerIsUser],
  );

export const v3Path = (tokenIn: Address, fee: number, tokenOut: Address) => encodePacked(["address", "uint24", "address"], [tokenIn, fee, tokenOut]);

const encodeV3 = (recipient: Address, amountIn: bigint, path: Hex, payerIsUser: boolean) =>
  encodeAbiParameters(
    [{ type: "address" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes" }, { type: "bool" }],
    [recipient, amountIn, 0n, path, payerIsUser],
  );

const encodeRecipientMin = (recipient: Address, min: bigint) => encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [recipient, min]);

const execute = (commands: number[], inputs: Hex[]) =>
  encodeFunctionData({ abi: ABI.router, functionName: "execute", args: [toHex(new Uint8Array(commands)), inputs] });

export type Tx = { to: Address; data: Hex; value?: bigint };

export type Route =
  | { ok: true; buy: (amountIn: bigint) => Tx; sell: (amount: bigint) => Tx }
  | { ok: false; reason: string };

/** Builds the buy and sell transactions a normal user would send through the Universal Router. */
export function routeFor(l: Launch): Route {
  if (!l.token) return { ok: false, reason: "Neither side of the pool is a known quote asset." };
  const token = l.token;
  if (l.protocol === "uniswap-v4" && l.key) {
    const key = l.key;
    if (key.currency0 !== NATIVE)
      return { ok: false, reason: "Only v4 pools paired with native ETH are simulated so far." };
    return {
      ok: true,
      buy: (amountIn) => ({ to: ADDR.universalRouter, data: execute([CMD.V4_SWAP], [encodeV4Swap(key, true, amountIn)]), value: amountIn }),
      sell: (amount) => ({ to: ADDR.universalRouter, data: execute([CMD.V4_SWAP], [encodeV4Swap(key, false, amount)]) }),
    };
  }
  const wethQuoted = l.quote?.toLowerCase() === ADDR.weth.toLowerCase();
  if (!wethQuoted) return { ok: false, reason: "Only pools quoted in ETH or WETH are simulated so far." };
  if (l.protocol === "uniswap-v2") {
    return {
      ok: true,
      buy: (amountIn) => ({
        to: ADDR.universalRouter,
        data: execute(
          [CMD.WRAP_ETH, CMD.V2_SWAP_EXACT_IN],
          [encodeRecipientMin(ADDRESS_THIS, amountIn), encodeV2(MSG_SENDER, amountIn, [ADDR.weth, token], false)],
        ),
        value: amountIn,
      }),
      sell: (amount) => ({
        to: ADDR.universalRouter,
        data: execute(
          [CMD.V2_SWAP_EXACT_IN, CMD.UNWRAP_WETH],
          [encodeV2(ADDRESS_THIS, amount, [token, ADDR.weth], true), encodeRecipientMin(MSG_SENDER, 0n)],
        ),
      }),
    };
  }
  if (l.protocol === "uniswap-v3" && l.fee !== undefined) {
    const fee = l.fee;
    return {
      ok: true,
      buy: (amountIn) => ({
        to: ADDR.universalRouter,
        data: execute(
          [CMD.WRAP_ETH, CMD.V3_SWAP_EXACT_IN],
          [encodeRecipientMin(ADDRESS_THIS, amountIn), encodeV3(MSG_SENDER, amountIn, v3Path(ADDR.weth, fee, token), false)],
        ),
        value: amountIn,
      }),
      sell: (amount) => ({
        to: ADDR.universalRouter,
        data: execute(
          [CMD.V3_SWAP_EXACT_IN, CMD.UNWRAP_WETH],
          [encodeV3(ADDRESS_THIS, amount, v3Path(token, fee, ADDR.weth), true), encodeRecipientMin(MSG_SENDER, 0n)],
        ),
      }),
    };
  }
  return { ok: false, reason: "No pool to trade against yet (auction or unsupported protocol)." };
}

/** The two approvals a user gives before selling through the Universal Router: token → Permit2 → router. */
export function approvals(token: Address): Tx[] {
  return [
    { to: token, data: encodeFunctionData({ abi: ABI.erc20, functionName: "approve", args: [ADDR.permit2, maxUint256] }) },
    {
      to: ADDR.permit2,
      data: encodeFunctionData({
        abi: ABI.permit2,
        functionName: "approve",
        args: [token, ADDR.universalRouter, (1n << 160n) - 1n, Number((1n << 48n) - 1n)],
      }),
    },
  ];
}
