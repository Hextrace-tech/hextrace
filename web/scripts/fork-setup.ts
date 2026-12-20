// Prepares the local Ethereum fork (scripts/fork.ps1) for trying the launchpad in the browser:
// unlocks and funds the four test wallets the app's "Mock" connector uses, and deploys the two HEXTRACE Launch
// contracts (vault, FeeSplitter) through CREATE2 when they are not there yet. Fork only: it refuses any other chain.
//   node --experimental-strip-types --no-warnings scripts/fork-setup.ts [extra wallet address to fund]
import { createPublicClient, createWalletClient, defineChain, formatEther, http, isAddress, parseEther, toHex, type Address } from "viem";
import { CREATE2_DEPLOYER, NETWORKS, OWN, UNISWAP } from "../src/lib/launch/config.ts";
import { LOCAL_TEST_ACCOUNTS } from "../src/lib/launch/accounts.ts";

const chain = defineChain({
  id: NETWORKS.local.chainId,
  name: NETWORKS.local.name,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [NETWORKS.local.rpc] } },
  contracts: { multicall3: { address: UNISWAP.multicall3 } },
});
const pub = createPublicClient({ chain, transport: http(undefined, { timeout: 120_000, retryCount: 0 }) });
const rpc = (method: string, params: unknown[]) => pub.request({ method: method as never, params: params as never });

if ((await pub.getChainId()) !== NETWORKS.local.chainId) throw new Error("Not the local fork (chain 31337). Start scripts/fork.ps1 first.");

const extra = process.argv.slice(2).filter((a) => isAddress(a)) as Address[];
for (const a of [...LOCAL_TEST_ACCOUNTS, ...extra]) {
  await rpc("anvil_impersonateAccount", [a]);
  await rpc("anvil_setBalance", [a, toHex(parseEther("100"))]);
  const code = await pub.getCode({ address: a });
  console.log(`${a}  100 ETH${code && code !== "0x" ? "  (has code on mainnet: do not use)" : ""}`);
}

const deployer = createWalletClient({ account: LOCAL_TEST_ACCOUNTS[0], chain, transport: http(undefined, { timeout: 120_000, retryCount: 0 }) });
for (const [name, c] of Object.entries(OWN)) {
  const code = await pub.getCode({ address: c.address });
  if (code && code !== "0x") {
    console.log(`${name} already at ${c.address}`);
    continue;
  }
  const gas = ((await pub.estimateGas({ account: LOCAL_TEST_ACCOUNTS[0], to: CREATE2_DEPLOYER, data: c.deployData })) * 3n) / 2n;
  const hash = await deployer.sendTransaction({ to: CREATE2_DEPLOYER, data: c.deployData, gas, chain });
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`${name} deployed at ${c.address} (gas ${r.gasUsed.toLocaleString("en-US")}, block ${r.blockNumber})`);
}
console.log(`Fork head ${await pub.getBlockNumber()} · creator wallet ${LOCAL_TEST_ACCOUNTS[0]} has ${formatEther(await pub.getBalance({ address: LOCAL_TEST_ACCOUNTS[0] }))} ETH`);
