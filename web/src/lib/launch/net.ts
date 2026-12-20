// HEXTRACE Launch in the browser: which network the app talks to, the wallet config, and the contract set in the
// shape the launch pages use (`Deployment`, the same shape LINTEL uses, so its pages port as they are).
import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors/injected";
import { mock } from "wagmi/connectors/mock";
import { defineChain, type Address } from "viem";
import { LOCAL_TEST_ACCOUNTS } from "./accounts.ts";
import { NETWORKS, OWN, RULES, UNISWAP, ZERO, same, short, type Network } from "./config.ts";
import { DEPLOY_BLOCK } from "./deployments.ts";

export { RULES, ZERO, same, short, LOCAL_TEST_ACCOUNTS };

export type Deployment = {
  chainId: number;
  /** First block to scan for HEXTRACE Launch auctions (the block the FeeSplitter was deployed). */
  deployBlock: number;
  poolManager: Address;
  positionManager: Address;
  ccaFactory: Address;
  ccaLens: Address;
  uerc20Factory: Address;
  launcher: Address;
  lbpStrategy: Address;
  vault: Address;
  feeSplitter: Address;
  /** InstantLaunchStrategy bound to the vault and FeeSplitter above. */
  instant: Address;
};

/** "local" = anvil fork of Ethereum mainnet on this computer (scripts/fork.ps1). Default is mainnet. */
export const NETWORK: Network = process.env.NEXT_PUBLIC_HX_NETWORK === "local" ? "local" : "mainnet";
const net = NETWORKS[NETWORK];
export const RPC = net.rpc;
export const EXPLORER = net.explorer;

/** null until the two HEXTRACE Launch contracts (vault, FeeSplitter) exist on that network. */
export const DEPLOY: Deployment | null =
  DEPLOY_BLOCK[NETWORK] === null
    ? null
    : {
        chainId: net.chainId,
        deployBlock: DEPLOY_BLOCK[NETWORK]!,
        poolManager: UNISWAP.poolManager,
        positionManager: UNISWAP.positionManager,
        ccaFactory: UNISWAP.ccaFactory,
        ccaLens: UNISWAP.ccaLens,
        uerc20Factory: UNISWAP.uerc20Factory,
        launcher: UNISWAP.launcher,
        lbpStrategy: UNISWAP.lbpStrategy,
        vault: OWN.vault.address,
        feeSplitter: OWN.feeSplitter.address,
        instant: OWN.instant.address,
      };

export const STATE_VIEW = UNISWAP.stateView;

export const chain = defineChain({
  id: net.chainId,
  name: net.name,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
  blockExplorers: EXPLORER ? { default: { name: "Etherscan", url: EXPLORER } } : undefined,
  contracts: { multicall3: { address: UNISWAP.multicall3 } },
});

export const wagmiConfig = createConfig({
  chains: [chain],
  connectors:
    NETWORK === "local"
      ? [mock({ accounts: LOCAL_TEST_ACCOUNTS as [Address, ...Address[]], features: { reconnect: true } }), injected()]
      : [injected()],
  transports: { [chain.id]: http(RPC, { batch: { wait: 20 }, retryCount: 3, retryDelay: 600 }) } as Record<number, ReturnType<typeof http>>,
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}

export const explorerAddress = (a: string) => (EXPLORER ? `${EXPLORER}/address/${a}` : "");
export const explorerTx = (h: string) => (EXPLORER ? `${EXPLORER}/tx/${h}` : "");
export const isZero = (a?: string | null) => !a || same(a, ZERO);
