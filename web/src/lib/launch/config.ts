// HEXTRACE Launch: networks, the Uniswap contracts it calls, and the fixed launch rules.
// Every Uniswap address below was checked on Ethereum mainnet on 2026-12-18 (code present, and listed in Uniswap's
// own READMEs: liquidity-launcher, continuous-clearing-auction, uerc20-factory). See apps/hextrace/launch/docs/L0-RISET.md.
// This file has no React or wallet code, so the fork scripts in web/scripts can import it too.
import { type Address, concat, getContractAddress, keccak256, encodeAbiParameters, toHex } from "viem";
import { FeeSplitterBytecode, InstantLaunchStrategyBytecode, UERC20BeneficiaryVaultBytecode } from "./artifacts.ts";

export const ZERO = "0x0000000000000000000000000000000000000000" as Address;
export const BURN = "0x000000000000000000000000000000000000dEaD" as Address;
/** The public CREATE2 deployer (same address on every EVM chain). Deploying through it gives fixed addresses. */
export const CREATE2_DEPLOYER = "0x4e59b44847b379578588920cA78FbF26c0B4956C" as Address;

/** Uniswap's official contracts on Ethereum mainnet. A local fork of mainnet has the same ones. */
export const UNISWAP = {
  launcher: "0x0000FffFBE8efE702c8703aE3477FF5dE3d319C0", // LiquidityLauncher v3.2.0
  lbpStrategy: "0x00EEF584dB27dF0Ca0eC54EFDb4Ea360B5cb2000", // LBPStrategy v4.0.0 ("always use the latest")
  ccaFactory: "0x000000001F26a0044BaA66024e7b6599c61963F8", // ContinuousClearingAuctionFactory v2.1.0
  ccaLens: "0xc3C65F5453A3674aDb693cbdA3C842545cD30f53", // CCALens v2.0.0
  uerc20Factory: "0x000000e200088D55C39a11F609E5F667729ad49b", // UERC20Factory v2.0.0
  poolManager: "0x000000000004444c5dc75cB358380D2e3dE08A90",
  positionManager: "0xbD216513d74C8cf14cf4747E6AaA6420FF64ee9e",
  stateView: "0x7fFE42C4a5DEeA5b0feC41C94C136Cf115597227",
  permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11",
  universalRouter: "0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af", // v4-capable Universal Router (same one the engine uses)
} as const satisfies Record<string, Address>;

// ---------- the two contracts HEXTRACE Launch deploys itself ----------
// Both are Uniswap's own code (liquidity-launcher v3.3.0 periphery), deployed unchanged through CREATE2.
// The LP position of every launch goes to the FeeSplitter and can never leave it; trading fees flow 100% to the
// vault, where only the token's creator can claim them. HEXTRACE takes no share.

export const SALT = keccak256(toHex("HEXTRACE Launch v1"));

const vaultInit = concat([
  UERC20BeneficiaryVaultBytecode,
  encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "address" }], [UNISWAP.positionManager, BURN, BURN]),
]);
const vaultAddress = getContractAddress({ opcode: "CREATE2", from: CREATE2_DEPLOYER, salt: SALT, bytecode: vaultInit });

const splitterInit = concat([
  FeeSplitterBytecode,
  encodeAbiParameters(
    [{ type: "address" }, { type: "tuple[]", components: [{ type: "address" }, { type: "uint16" }, { type: "uint16" }, { type: "bool" }] }],
    [UNISWAP.positionManager, [[vaultAddress, 10_000, 10_000, true]]],
  ),
]);
const splitterAddress = getContractAddress({ opcode: "CREATE2", from: CREATE2_DEPLOYER, salt: SALT, bytecode: splitterInit });

// Instant launch: Uniswap's InstantLaunchStrategy (same v3.3.0 code), bound to the FeeSplitter and vault above.
// It puts the whole fixed supply of 1,000,000,000 tokens as a single-sided LP position in a native ETH/token v4 pool
// (0.25% fee, no hook) opening at INSTANT.initialTick, so the token trades from the launch block. The opening tick is
// the one Uniswap uses on Robinhood Chain: about 2.5 ETH for the whole supply at the opening price.
export const INSTANT = {
  initialTick: 198_050,
  supply: 1_000_000_000n * 10n ** 18n,
  lpFee: 2_500,
  tickSpacing: 25,
} as const;

const instantInit = concat([
  InstantLaunchStrategyBytecode,
  encodeAbiParameters(
    [{ type: "address" }, { type: "address" }, { type: "address" }, { type: "address" }, { type: "address" }, { type: "int24" }],
    [UNISWAP.launcher, UNISWAP.positionManager, UNISWAP.poolManager, splitterAddress, vaultAddress, INSTANT.initialTick],
  ),
]);
const instantAddress = getContractAddress({ opcode: "CREATE2", from: CREATE2_DEPLOYER, salt: SALT, bytecode: instantInit });

/** What the setup transactions send to the CREATE2 deployer (salt ++ initcode), in this order. */
export const OWN = {
  vault: { address: vaultAddress, deployData: concat([SALT, vaultInit]) },
  feeSplitter: { address: splitterAddress, deployData: concat([SALT, splitterInit]) },
  instant: { address: instantAddress, deployData: concat([SALT, instantInit]) },
} as const;

// ---------- networks ----------

/** "local" = anvil fork of Ethereum mainnet on this computer (chain id 31337, so a wallet never mixes it up with
 *  the real mainnet). "mainnet" = Ethereum. */
export type Network = "local" | "mainnet";
export const NETWORKS = {
  local: { chainId: 31337, name: "Ethereum fork (local)", rpc: "http://127.0.0.1:8547", explorer: "" },
  mainnet: { chainId: 1, name: "Ethereum", rpc: "https://ethereum-rpc.publicnode.com", explorer: "https://etherscan.io" },
} as const;

/** Blocks on Ethereum come every 12 seconds (slot time). */
export const BLOCK_SECONDS = 12;

// ---------- fixed launch rules ----------
// The creator chooses the token, schedule, starting price and target. Everything below is the same for every launch.
export const RULES = {
  /** Unsold auction tokens are burned. */
  burn: BURN,
  /** Uniswap v4 pool the raise migrates into: 0.3% fee, no hook. */
  poolFee: 3000,
  poolTickSpacing: 60,
  /** Half the supply is sold in the auction, the other half is paired with 100% of the raise in a full-range LP. */
  lpShareBps: 5000,
  minDurationMin: 30,
  maxDurationMin: 7 * 24 * 60,
  /** The last part of the auction sells 15% of the supply over at least 10 blocks, never in one block. */
  endPhaseBps: 1500,
  endPhaseMinBlocks: 10,
  /** Bid price steps are 1% of the starting price. */
  tickBpsOfFloor: 100,
  /** Tokens become claimable 5 blocks (1 minute) after the end; anyone can create the pool 10 blocks after the end. */
  claimDelayBlocks: 5,
  migrationDelayBlocks: 10,
} as const;

export const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
