// L1: the whole HEXTRACE Launch flow on a local fork of Ethereum mainnet, against Uniswap's real contracts.
// Run scripts/fork.sh first, then:  node --experimental-strip-types --no-warnings scripts/launch-e2e.ts
// It uses anvil's unlocked test accounts (fork only, no real funds) and exits with code 1 on the first failed check.
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  defineChain,
  encodeAbiParameters,
  encodeFunctionData,
  formatEther,
  http,
  keccak256,
  parseAbi,
  parseEther,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { auctionAbi, instantAbi, launcherAbi, lensAbi, posmAbi, splitterAbi, stateViewAbi, strategyAbi, tokenAbi, uerc20FactoryAbi, vaultAbi } from "../src/lib/launch/abi.ts";
import { BURN, CREATE2_DEPLOYER, INSTANT, NETWORKS, OWN, RULES, UNISWAP, ZERO, same } from "../src/lib/launch/config.ts";
import { instantCalldata, launchCalldata, plan, type LaunchForm } from "../src/lib/launch/plan.ts";
import { Q96, toTick } from "../src/lib/launch/price.ts";

const chain = defineChain({
  id: NETWORKS.local.chainId,
  name: NETWORKS.local.name,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [NETWORKS.local.rpc] } },
  contracts: { multicall3: { address: UNISWAP.multicall3 } },
});
const pub = createPublicClient({ chain, transport: http(undefined, { timeout: 120_000, retryCount: 0 }) });
// Fresh addresses, impersonated on the fork. anvil's well-known test accounts are NOT used: their keys are public,
// and on Ethereum mainnet someone has set EIP-7702 "sweeper" code on them that forwards every wei received, which
// made balances look unchanged in an earlier run.
const [DEV, B1, B2, B3] = ["creator", "bidder 1", "bidder 2", "bidder 3"].map((n) => `0x${keccak256(toHex(`hextrace launch fork ${n}`)).slice(26)}` as Address);
const wallet = (account: Address) => createWalletClient({ account, chain, transport: http(undefined, { timeout: 120_000, retryCount: 0 }) });

let failures = 0;
/** Token addresses come from name + symbol, so every run uses new ones. */
const RUN = String(Date.now() % 100000);
const t0 = Date.now();
function check(ok: boolean, what: string, detail = "") {
  console.log(`${ok ? "  ok  " : "  FAIL"}  ${what}${detail ? ` · ${detail}` : ""}`);
  if (!ok) failures++;
}
const rpc = (method: string, params: unknown[] = []) => pub.request({ method: method as never, params: params as never });
/** Mines up to a block in steps of 50 (one big anvil_mine on a fork can take longer than an HTTP timeout). */
const mineTo = async (block: bigint) => {
  for (let head = await pub.getBlockNumber(); head < block; head = await pub.getBlockNumber()) {
    const n = block - head > 50n ? 50n : block - head;
    await rpc("anvil_mine", [toHex(n)]);
  }
};
async function send(from: Address, to: Address, data: Hex, value = 0n) {
  // The node's estimate is too tight for CCA bids (a bid that lands one block later checkpoints one more block and
  // ran out of gas at exactly the estimate on the fork), so every transaction gets 50% headroom, as the web app does.
  const gas = ((await pub.estimateGas({ account: from, to, data, value })) * 3n) / 2n;
  const hash = await wallet(from).sendTransaction({ to, data, value, gas, chain });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`tx reverted: ${hash}`);
  return r;
}
/** Simulates first (so a revert shows its decoded reason), then sends. */
async function call(from: Address, address: Address, abi: Parameters<typeof encodeFunctionData>[0]["abi"], functionName: string, args: unknown[], value = 0n) {
  try {
    await pub.simulateContract({ account: from, address, abi, functionName, args, value } as never);
  } catch (e) {
    const err = e as { shortMessage?: string; cause?: { data?: { errorName?: string; args?: unknown[] } } };
    const d = err.cause?.data;
    throw new Error(`${functionName} would revert: ${d?.errorName ? `${d.errorName}(${(d.args ?? []).map(String).join(", ")})` : err.shortMessage}`);
  }
  return send(from, address, encodeFunctionData({ abi, functionName, args } as never), value);
}

/** Deploys the vault and the FeeSplitter through CREATE2 when they are not on the chain yet. */
async function setup() {
  for (const [name, c] of Object.entries(OWN)) {
    const before = await pub.getCode({ address: c.address });
    if (!before || before === "0x") await send(DEV, CREATE2_DEPLOYER, c.deployData);
    const code = await pub.getCode({ address: c.address });
    check(!!code && code !== "0x", `${name} at ${c.address}`, before && before !== "0x" ? "already there" : "deployed");
  }
  const splits = await pub.readContract({ address: OWN.feeSplitter.address, abi: splitterAbi, functionName: "getSplits" });
  check(splits.length === 1 && same(splits[0].recipient, OWN.vault.address) && splits[0].nativeBps === 10_000, "FeeSplitter sends 100% of fees to the vault");
}

async function launch(form: LaunchForm) {
  const head = await pub.getBlockNumber();
  const r = plan(form, head, 1 / 12);
  if (!r.ok) throw new Error(`plan refused: ${JSON.stringify(r.errors)}`);
  const p = r.plan;
  const graffiti = await pub.readContract({ address: UNISWAP.launcher, abi: launcherAbi, functionName: "getGraffiti", args: [DEV] });
  const token = await pub.readContract({
    address: UNISWAP.uerc20Factory,
    abi: uerc20FactoryAbi,
    functionName: "getUERC20Address",
    args: [form.name, form.symbol, 18, UNISWAP.launcher, graffiti],
  });
  const receipt = await send(DEV, UNISWAP.launcher, launchCalldata(form, p, DEV, token));
  let auction: Address | undefined;
  for (const log of receipt.logs) {
    if (!same(log.address, UNISWAP.lbpStrategy)) continue;
    try {
      const ev = decodeEventLog({ abi: strategyAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "InitializerCreated") auction = ev.args.initializer;
    } catch {}
  }
  if (!auction) throw new Error("no InitializerCreated event");
  console.log(`  launch tx gas ${receipt.gasUsed.toLocaleString("en-US")} · token ${token} · auction ${auction}`);
  return { p, token, auction };
}

async function bid(who: Address, auction: Address, p: { floorQ96: bigint; tickSpacing: bigint }, timesFloor: number, eth: string) {
  const max = toTick((p.floorQ96 * BigInt(Math.round(timesFloor * 100))) / 100n, p.floorQ96, p.tickSpacing);
  const amount = parseEther(eth);
  const r = await call(who, auction, auctionAbi, "submitBid", [max, amount, who, "0x"], amount);
  for (const log of r.logs) {
    try {
      const ev = decodeEventLog({ abi: auctionAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "BidSubmitted") return { id: ev.args.id, owner: who, max, amount };
    } catch {}
  }
  throw new Error("no BidSubmitted");
}

/** Tokens and ETH refunded, as the auction itself reports them in BidExited. */
function exited(r: { logs: { address: Address; data: Hex; topics: [Hex, ...Hex[]] | [] }[] }) {
  for (const log of r.logs) {
    try {
      const ev = decodeEventLog({ abi: auctionAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "BidExited") return { filled: ev.args.tokensFilled, refund: ev.args.currencyRefunded };
    } catch {}
  }
  return { filled: 0n, refund: 0n };
}

/** Same walk over checkpoints as the web app: the hints exitPartiallyFilledBid needs. */
async function exitHints(auction: Address, startBlock: bigint, maxPrice: bigint) {
  let lastFullyFilled = 0n;
  let outbid = 0n;
  const last = await pub.readContract({ address: auction, abi: auctionAbi, functionName: "lastCheckpointedBlock" });
  let blk = startBlock;
  for (let guard = 0; blk !== 0n && guard < 5000; guard++) {
    const cp = await pub.readContract({ address: auction, abi: auctionAbi, functionName: "checkpoints", args: [blk] });
    if (cp.clearingPrice < maxPrice) lastFullyFilled = blk;
    if (cp.clearingPrice > maxPrice && outbid === 0n) outbid = blk;
    if (blk === last || cp.next === 0n || cp.next === blk) break;
    blk = cp.next;
  }
  return { lastFullyFilled, outbid };
}

const routerAbi = parseAbi(["function execute(bytes commands, bytes[] inputs) payable"]);
const UNIVERSAL_ROUTER = "0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af" as Address;

/** A real buy on the new pool through the Universal Router (V4_SWAP: exact-in single, settle all, take all). */
async function buy(who: Address, key: { currency0: Address; currency1: Address; fee: number; tickSpacing: number; hooks: Address }, eth: string) {
  const amountIn = parseEther(eth);
  const POOL_KEY = { type: "tuple", components: [{ name: "currency0", type: "address" }, { name: "currency1", type: "address" }, { name: "fee", type: "uint24" }, { name: "tickSpacing", type: "int24" }, { name: "hooks", type: "address" }] } as const;
  const swap = encodeAbiParameters(
    [{ type: "tuple", components: [{ name: "poolKey", ...POOL_KEY }, { name: "zeroForOne", type: "bool" }, { name: "amountIn", type: "uint128" }, { name: "amountOutMinimum", type: "uint128" }, { name: "hookData", type: "bytes" }] }],
    [{ poolKey: key, zeroForOne: true, amountIn, amountOutMinimum: 0n, hookData: "0x" }],
  );
  const settle = encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [key.currency0, amountIn]);
  const take = encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [key.currency1, 0n]);
  const input = encodeAbiParameters([{ type: "bytes" }, { type: "bytes[]" }], [toHex(new Uint8Array([0x06, 0x0c, 0x0f])), [swap, settle, take]]);
  return call(who, UNIVERSAL_ROUTER, routerAbi, "execute", [toHex(new Uint8Array([0x10])), [input]], amountIn);
}

async function happyPath() {
  console.log("\nA. Launch that reaches its target");
  const form: LaunchForm = {
    name: `Fork Test ${RUN}`,
    symbol: `FORK${RUN}`,
    description: "HEXTRACE Launch fork test",
    website: "https://example.com",
    image: "",
    x: "@hextrace",
    supply: "1000000",
    floorPrice: "0.000001",
    minRaise: "0.3",
    durationMin: "30",
    startInMin: "2",
  };
  const { p, token, auction } = await launch(form);
  const params = await pub.readContract({ address: UNISWAP.lbpStrategy, abi: strategyAbi, functionName: "initializers", args: [auction] });
  check(same(params.positionRecipient, OWN.feeSplitter.address), "LP will go to the FeeSplitter");
  check(same(params.recipient, DEV), "creator is the migration recipient");
  check(params.reservedTokenAmountForLP === p.lpReserve, "half the supply is held for the LP", formatEther(p.lpReserve));
  check(same(await pub.readContract({ address: auction, abi: auctionAbi, functionName: "tokensRecipient" }), BURN), "unsold auction tokens go to the burn address");
  const meta = await pub.readContract({ address: token, abi: tokenAbi, functionName: "metadata" });
  check(meta[0] === form.description && meta[1] === form.website, "token metadata stored on chain");

  await mineTo(p.startBlock);
  // B3 bids just above the price at that moment, then B2's larger bid pushes the price past it (partial-exit path).
  const b1 = await bid(B1, auction, p, 5, "0.4");
  await rpc("anvil_mine", ["0x5"]);
  const now = (await pub.simulateContract({ address: UNISWAP.ccaLens, abi: lensAbi, functionName: "state", args: [auction] })).result.checkpoint.clearingPrice;
  const b3 = await bid(B3, auction, p, Number((now * 100n) / p.floorQ96) / 100 + 0.03, "0.05");
  await rpc("anvil_mine", ["0x5"]);
  const b2 = await bid(B2, auction, p, 8, "0.6");
  const bids = [b1, b2, b3];
  check(bids.length === 3, "three bids placed", `B3 at ${(Number(b3.max) / Number(p.floorQ96)).toFixed(2)}× the starting price`);

  await mineTo(p.endBlock + 1n);
  // The auction's own getters show the last checkpoint; CCALens checkpoints in a simulated call, so it is current.
  const st = (await pub.simulateContract({ address: UNISWAP.ccaLens, abi: lensAbi, functionName: "state", args: [auction] })).result;
  const raised = st.currencyRaised;
  const grad = st.isGraduated;
  const final = st.checkpoint.clearingPrice;
  check(grad, "auction graduated", `raised ${formatEther(raised)} ETH, final price ${Number((final * 10n ** 18n) / Q96) / 1e18} ETH/token`);

  await mineTo(p.claimBlock);
  for (const b of bids) {
    const startBlock = (await pub.readContract({ address: auction, abi: auctionAbi, functionName: "bids", args: [b.id] })).startBlock;
    let r;
    if (b.max > final) r = await call(b.owner, auction, auctionAbi, "exitBid", [b.id]);
    else {
      const h = await exitHints(auction, startBlock, b.max);
      r = await call(b.owner, auction, auctionAbi, "exitPartiallyFilledBid", [b.id, h.lastFullyFilled, h.outbid]);
    }
    const x = exited(r);
    if (x.filled > 0n) await call(b.owner, auction, auctionAbi, "claimTokens", [b.id]);
    const got = await pub.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [b.owner] });
    const spent = b.amount - x.refund;
    check(got === x.filled && x.refund <= b.amount, `bid ${b.id} exited and claimed`, `max ${(Number(b.max) / Number(p.floorQ96)).toFixed(2)}×: ${formatEther(got)} tokens for ${formatEther(spent)} ETH, ${formatEther(x.refund)} ETH back`);
  }

  await mineTo(p.migrationBlock);
  const mig = await call(B3, UNISWAP.lbpStrategy, strategyAbi, "migrate", [auction]);
  let key: { currency0: Address; currency1: Address; fee: number; tickSpacing: number; hooks: Address } | undefined;
  let migrated = false;
  const nfts: bigint[] = [];
  for (const log of mig.logs) {
    try {
      if (same(log.address, UNISWAP.lbpStrategy)) {
        const ev = decodeEventLog({ abi: strategyAbi, data: log.data, topics: log.topics });
        if (ev.eventName === "Migrated") migrated = true;
      }
      if (same(log.address, UNISWAP.positionManager)) {
        const ev = decodeEventLog({ abi: posmAbi, data: log.data, topics: log.topics });
        if (ev.eventName === "Transfer" && same(ev.args.from, ZERO)) {
          nfts.push(ev.args.id);
          check(same(ev.args.to, OWN.feeSplitter.address), `LP NFT #${ev.args.id} minted straight to the FeeSplitter`);
        }
      }
    } catch {}
  }
  // Migrated indexes the pool key (only its hash is in the log), so the key is read from the LP NFT itself.
  if (nfts.length) key = (await pub.readContract({ address: UNISWAP.positionManager, abi: posmAbi, functionName: "getPoolAndPositionInfo", args: [nfts[0]] }))[0];
  check(migrated && !!key, "pool created on Uniswap v4", key ? `fee ${key.fee}, tickSpacing ${key.tickSpacing}, hook ${key.hooks}` : "");
  if (!key) return;
  const poolId = keccak256(encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }], [key.currency0, key.currency1, key.fee, key.tickSpacing, key.hooks]));
  const slot0 = await pub.readContract({ address: UNISWAP.stateView, abi: stateViewAbi, functionName: "getSlot0", args: [poolId] });
  check(slot0[0] > 0n, "pool has a price", `sqrtPriceX96 ${slot0[0]}`);
  console.log(`  migrate gas ${mig.gasUsed.toLocaleString("en-US")} · pool ${poolId}`);

  // Trading fees: a real buy, then the splitter pushes the fees into the vault, and only the creator can claim them.
  const tokBefore = await pub.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [B2] });
  await buy(B2, key, "0.05");
  const tokAfter = await pub.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [B2] });
  check(tokAfter > tokBefore, "a normal buy on the new pool works", `+${formatEther(tokAfter - tokBefore)} FORK for 0.05 ETH`);
  await call(B3, OWN.feeSplitter.address, splitterAbi, "collectFees", [nfts]);
  const owed = await pub.readContract({ address: OWN.vault.address, abi: vaultAbi, functionName: "amounts", args: [nfts[0]] });
  check(owed[0] > 0n || owed[1] > 0n, "fees reached the vault", `${formatEther(owed[0])} ETH + ${formatEther(owed[1])} FORK owed to the creator`);
  let strangerBlocked = false;
  try {
    await call(B3, OWN.vault.address, vaultAbi, "claim", [nfts[0], 0n, 0n]);
  } catch {
    strangerBlocked = true;
  }
  check(strangerBlocked, "a stranger cannot claim the creator's fees");
  const devBefore = await pub.getBalance({ address: DEV });
  const cl = await call(DEV, OWN.vault.address, vaultAbi, "claim", [nfts[0], 0n, 0n]);
  const devAfter = await pub.getBalance({ address: DEV });
  const gasCost = cl.gasUsed * cl.effectiveGasPrice;
  check(devAfter + gasCost > devBefore, "the creator claimed the fees", `+${formatEther(devAfter + gasCost - devBefore)} ETH`);
  check(same(await pub.readContract({ address: UNISWAP.positionManager, abi: posmAbi, functionName: "ownerOf", args: [nfts[0]] }), OWN.feeSplitter.address), "LP NFT still locked in the FeeSplitter");
}

async function failedPath() {
  console.log("\nB. Launch that misses its target");
  const form: LaunchForm = {
    name: `Fork Miss ${RUN}`,
    symbol: `MISS${RUN}`,
    description: "",
    website: "",
    image: "",
    x: "",
    supply: "1000000",
    floorPrice: "0.000001",
    minRaise: "5",
    durationMin: "30",
    startInMin: "2",
  };
  const { p, token, auction } = await launch(form);
  await mineTo(p.startBlock);
  const b = await bid(B1, auction, p, 3, "0.2");
  await mineTo(p.endBlock + 1n);
  const st = (await pub.simulateContract({ address: UNISWAP.ccaLens, abi: lensAbi, functionName: "state", args: [auction] })).result;
  check(!st.isGraduated, "auction did not graduate (target 5 ETH, 0.2 ETH bid)", `raised ${formatEther(st.currencyRaised)} ETH`);
  await mineTo(p.claimBlock);
  const x = exited(await call(B1, auction, auctionAbi, "exitBid", [b.id]));
  check(x.refund === b.amount && x.filled === 0n, "bidder refunded in full", `${formatEther(x.refund)} ETH`);
  await mineTo(p.migrationBlock);
  let migrateReverted = false;
  try {
    await call(B3, UNISWAP.lbpStrategy, strategyAbi, "migrate", [auction]);
  } catch {
    migrateReverted = true;
  }
  check(migrateReverted, "no pool is created for a failed auction");
  // LBPStrategy v4.0.0: only the recipient (the creator) can start recovery; it unlocks after RECOVERY_DELAY.
  let strangerBlocked = false;
  try {
    await call(B3, UNISWAP.lbpStrategy, strategyAbi, "requestRecovery", [auction]);
  } catch {
    strangerBlocked = true;
  }
  check(strangerBlocked, "a stranger cannot start recovery");
  await call(DEV, UNISWAP.lbpStrategy, strategyAbi, "requestRecovery", [auction]);
  const delay = await pub.readContract({ address: UNISWAP.lbpStrategy, abi: strategyAbi, functionName: "RECOVERY_DELAY" });
  await rpc("evm_increaseTime", [toHex(delay + 1n)]);
  await rpc("anvil_mine", ["0x1"]);
  await call(DEV, UNISWAP.lbpStrategy, strategyAbi, "recover", [auction]);
  const back = await pub.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [DEV] });
  check(back === p.lpReserve, "creator recovered the LP half of the supply after the delay", `${formatEther(back)} MISS, delay ${delay}s`);
}

async function instantPath() {
  console.log("\nC. Instant launch (trades from the launch block)");
  const f = { name: `Fork Instant ${RUN}`, symbol: `INST${RUN}`, description: "instant", website: "", image: "", x: "" };
  const graffiti = await pub.readContract({ address: UNISWAP.launcher, abi: launcherAbi, functionName: "getGraffiti", args: [DEV] });
  const token = await pub.readContract({ address: UNISWAP.uerc20Factory, abi: uerc20FactoryAbi, functionName: "getUERC20Address", args: [f.name, f.symbol, 18, UNISWAP.launcher, graffiti] });
  const r = await send(DEV, UNISWAP.launcher, instantCalldata(f, DEV, token));
  let key: { currency0: Address; currency1: Address; fee: number; tickSpacing: number; hooks: Address } | undefined;
  let nft: bigint | undefined;
  for (const log of r.logs) {
    try {
      if (same(log.address, OWN.instant.address)) {
        const ev = decodeEventLog({ abi: instantAbi, data: log.data, topics: log.topics });
        if (ev.eventName === "TokenLaunched") key = ev.args.key;
      }
      if (same(log.address, UNISWAP.positionManager)) {
        const ev = decodeEventLog({ abi: posmAbi, data: log.data, topics: log.topics });
        if (ev.eventName === "Transfer" && same(ev.args.to, OWN.feeSplitter.address)) nft = ev.args.id;
      }
    } catch {}
  }
  console.log(`  launch tx gas ${r.gasUsed.toLocaleString("en-US")} · token ${token}`);
  check(!!key && key.fee === INSTANT.lpFee && key.tickSpacing === INSTANT.tickSpacing && same(key.hooks, ZERO) && same(key.currency0, ZERO), "ETH/token pool opened in the launch tx", key ? `fee ${key.fee}, tickSpacing ${key.tickSpacing}, no hook` : "");
  check(nft !== undefined, "whole supply locked as LP in the FeeSplitter", nft !== undefined ? `NFT #${nft}` : "");
  const left = await pub.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [DEV] });
  check(left === 0n, "creator holds no tokens");
  if (!key || nft === undefined) return;
  const before = await pub.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [B1] });
  await buy(B1, key, "0.1");
  const got = (await pub.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [B1] })) - before;
  check(got > 0n, "a buy in the same minute works", `0.1 ETH → ${formatEther(got)} ${f.symbol}`);
  await call(B3, OWN.feeSplitter.address, splitterAbi, "collectFees", [[nft]]);
  const owed = await pub.readContract({ address: OWN.vault.address, abi: vaultAbi, functionName: "amounts", args: [nft] });
  check(owed[0] > 0n, "swap fee reached the vault", `${formatEther(owed[0])} ETH`);
  const devBefore = await pub.getBalance({ address: DEV });
  const cl = await call(DEV, OWN.vault.address, vaultAbi, "claim", [nft, 0n, 0n]);
  const gained = (await pub.getBalance({ address: DEV })) + cl.gasUsed * cl.effectiveGasPrice - devBefore;
  check(gained === owed[0], "the creator claimed the fee", `+${formatEther(gained)} ETH`);
}

try {
  const id = await pub.getChainId();
  if (id !== NETWORKS.local.chainId) throw new Error(`expected the local fork (31337), got chain ${id}`);
  console.log(`Fork at block ${await pub.getBlockNumber()}`);
  for (const a of [DEV, B1, B2, B3]) {
    await rpc("anvil_impersonateAccount", [a]);
    await rpc("anvil_setBalance", [a, toHex(parseEther("100"))]);
    const code = await pub.getCode({ address: a });
    if (code && code !== "0x") throw new Error(`test account ${a} has code on mainnet`);
  }
  console.log("\n0. Setup");
  await setup();
  await happyPath();
  await failedPath();
  await instantPath();
} catch (e) {
  failures++;
  console.log(`  FAIL  ${(e as Error).message}`);
}
console.log(`\n${failures ? `${failures} check(s) failed` : "All checks passed"} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(failures ? 1 : 0);
