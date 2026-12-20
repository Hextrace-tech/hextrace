import type { Address } from "viem";

// Ethereum mainnet (chain 1). Every address below was checked to hold code on 2026-12-17.
export const ADDR = {
  poolManager: "0x000000000004444c5dc75cB358380D2e3dE08A90", // Uniswap v4 singleton
  positionManager: "0xbD216513d74C8cf14cf4747E6AaA6420FF64ee9e",
  stateView: "0x7fFE42C4a5DEeA5b0feC41C94C136Cf115597227",
  universalRouter: "0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af", // v4-capable Universal Router
  permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11",
  v2Factory: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f",
  v3Factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984",
  ccaFactory: "0x000000001F26a0044BaA66024e7b6599c61963F8", // Uniswap Continuous Clearing Auction factory v2.1.0
  weth: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
} as const satisfies Record<string, Address>;

export const NATIVE: Address = "0x0000000000000000000000000000000000000000";

// Quote assets: the side of a pool that is money, so the other side is the launched token.
export const QUOTES: Record<string, string> = {
  [NATIVE.toLowerCase()]: "ETH",
  [ADDR.weth.toLowerCase()]: "WETH",
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": "USDC",
  "0xdac17f958d2ee523a2206206994597c13d831ec7": "USDT",
  "0x6b175474e89094c44da98b954eedeac495271d0f": "DAI",
};

// Keyless public endpoints that answered eth_simulateV1 on 2026-12-17. dRPC also answered debug_traceCall.
// HEXTRACE_RPCS (comma separated) replaces this list, e.g. to add free keyed endpoints later.
export const DEFAULT_RPCS = [
  "https://ethereum-rpc.publicnode.com",
  "https://eth.drpc.org",
  "https://1rpc.io/eth",
  "https://eth.merkle.io",
];
