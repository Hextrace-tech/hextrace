// Illustrative data for the landing page only. None of these addresses, blocks or numbers come from the chain;
// every window that shows them carries a visible "Sample" tag so nobody mistakes them for a real report.

export type FactState = "read" | "unknown" | "revert";

export type Fact = {
  label: string;
  value: string;
  state: FactState;
  /** Where the callout sits around the report card in the hero window (desktop only). */
  side: "left" | "right";
};

export const SAMPLE = {
  token: "$TIDE",
  tokenAddress: "0x7a3f…c91e",
  poolId: "0x3be1…a04c",
  block: 21904118,
  blockHash: "0x9f2c4d…e1a7",
  url: "hextrace.xyz/launch/0x7a3f…c91e",
};

export const HERO_FACTS: Fact[] = [
  { label: "Sell path", value: "works at block 21,904,118", state: "read", side: "left" },
  { label: "Round-trip loss", value: "2.2% → 2.4% after 20 blocks", state: "read", side: "left" },
  { label: "Hook flags", value: "4 of 14 set", state: "read", side: "left" },
  { label: "Dynamic fee", value: "cap not readable", state: "unknown", side: "left" },
  { label: "First-block buyers", value: "18.4% of supply", state: "read", side: "right" },
  { label: "Funding", value: "2 hops to a named bridge", state: "read", side: "right" },
  { label: "LP position", value: "locked to 2027-06-14", state: "read", side: "right" },
  { label: "Proxy slots", value: "empty — no proxy found", state: "unknown", side: "right" },
];

// The 14 permission bits of a Uniswap v4 hook address (v4-core Hooks.sol), highest bit first.
export const HOOK_FLAGS: { bit: number; name: string; on: boolean; delta?: boolean }[] = [
  { bit: 13, name: "beforeInitialize", on: false },
  { bit: 12, name: "afterInitialize", on: true },
  { bit: 11, name: "beforeAddLiquidity", on: false },
  { bit: 10, name: "afterAddLiquidity", on: false },
  { bit: 9, name: "beforeRemoveLiquidity", on: true },
  { bit: 8, name: "afterRemoveLiquidity", on: false },
  { bit: 7, name: "beforeSwap", on: true },
  { bit: 6, name: "afterSwap", on: true },
  { bit: 5, name: "beforeDonate", on: false },
  { bit: 4, name: "afterDonate", on: false },
  { bit: 3, name: "beforeSwapReturnDelta", on: false, delta: true },
  { bit: 2, name: "afterSwapReturnDelta", on: false, delta: true },
  { bit: 1, name: "afterAddLiquidityReturnDelta", on: false, delta: true },
  { bit: 0, name: "afterRemoveLiquidityReturnDelta", on: false, delta: true },
];

export const PROMISES = [
  { claim: "LP locked for 180 days", observed: "Locked to 2027-06-14", state: "read" as FactState },
  { claim: "Team buys 0 in block one", observed: "0 team wallets in block N", state: "read" as FactState },
  { claim: "Vesting 12 months, linear", observed: "Vesting contract not found", state: "unknown" as FactState },
  { claim: "No mint after launch", observed: "mint() reverted for owner at N+20", state: "read" as FactState },
];

export const SELL_RUNS = [
  { at: "N", block: "21,904,118", result: "ok", loss: 2.2 },
  { at: "N+5", block: "21,904,123", result: "ok", loss: 2.2 },
  { at: "N+10", block: "21,904,128", result: "ok", loss: 2.3 },
  { at: "N+20", block: "21,904,138", result: "ok", loss: 2.4 },
];

export const FIRST_BUYERS = [
  { wallet: "0x41d0…7be2", block: "N", share: 6.1, linked: true },
  { wallet: "0x9c3a…02f1", block: "N", share: 4.8, linked: true },
  { wallet: "0x07ee…d9a4", block: "N", share: 3.9, linked: false },
  { wallet: "0xb812…4c60", block: "N+1", share: 2.2, linked: false },
  { wallet: "0x5f9d…a13e", block: "N+2", share: 1.4, linked: false },
];

export const FUNDING = [
  { hop: 0, address: "0xdeployer · 0x2c71…f00d", label: "Deployer" },
  { hop: 1, address: "0x8e4b…19ac", label: "Unnamed wallet" },
  { hop: 2, address: "0x3154…0d2e", label: "Named bridge" },
];

