import type { Address } from "viem";

// Uniswap v4 hook permissions live in the lowest 14 bits of the hook's address (v4-core src/libraries/Hooks.sol).
export const HOOK_FLAGS = [
  { bit: 13, name: "beforeInitialize" },
  { bit: 12, name: "afterInitialize" },
  { bit: 11, name: "beforeAddLiquidity" },
  { bit: 10, name: "afterAddLiquidity" },
  { bit: 9, name: "beforeRemoveLiquidity" },
  { bit: 8, name: "afterRemoveLiquidity" },
  { bit: 7, name: "beforeSwap" },
  { bit: 6, name: "afterSwap" },
  { bit: 5, name: "beforeDonate" },
  { bit: 4, name: "afterDonate" },
  { bit: 3, name: "beforeSwapReturnDelta", delta: true },
  { bit: 2, name: "afterSwapReturnDelta", delta: true },
  { bit: 1, name: "afterAddLiquidityReturnDelta", delta: true },
  { bit: 0, name: "afterRemoveLiquidityReturnDelta", delta: true },
] as const;

export const ALL_HOOK_MASK = (1 << 14) - 1;

/** v4-core LPFeeLibrary: a pool whose fee field equals this flag lets its hook set the LP fee at any time. */
export const DYNAMIC_FEE_FLAG = 0x800000;
/** Largest static LP fee, in hundredths of a basis point (100%). */
export const MAX_LP_FEE = 1_000_000;

export type HookFlags = {
  /** The low 14 bits as a number, e.g. 0x12c0. */
  bits: number;
  set: string[];
  /** Flags that let the hook change the amounts a swapper or LP receives. */
  returnsDelta: string[];
};

export function decodeHookFlags(hooks: Address): HookFlags {
  const bits = Number(BigInt(hooks) & BigInt(ALL_HOOK_MASK));
  const set: string[] = [];
  const returnsDelta: string[] = [];
  for (const f of HOOK_FLAGS) {
    if (bits & (1 << f.bit)) {
      set.push(f.name);
      if ("delta" in f && f.delta) returnsDelta.push(f.name);
    }
  }
  return { bits, set, returnsDelta };
}

export type FeeField =
  | { kind: "dynamic"; raw: number }
  | { kind: "static"; raw: number; percent: number }
  | { kind: "invalid"; raw: number };

/** Reads the `fee` field of a v4 PoolKey. A dynamic fee has no on-chain cap visible from the key. */
export function decodeFeeField(fee: number): FeeField {
  if (fee === DYNAMIC_FEE_FLAG) return { kind: "dynamic", raw: fee };
  if (fee >= 0 && fee <= MAX_LP_FEE) return { kind: "static", raw: fee, percent: fee / 10_000 };
  return { kind: "invalid", raw: fee };
}

export const hasHook = (hooks: Address) => BigInt(hooks) !== 0n;
