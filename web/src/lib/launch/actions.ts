// Every transaction the UI can send. Each one is simulated first, so a call that would revert never reaches
// the wallet. The UI never holds keys: the wallet signs, the app only asks.
import { estimateGas, getPublicClient, sendTransaction, simulateContract, writeContract } from "wagmi/actions";
import type { Address, Hex, PublicClient } from "viem";
import { auctionAbi, splitterAbi, strategyAbi, vaultAbi } from "./abi";
import { wagmiConfig as C, type Deployment } from "./net";
import { exitHints } from "./reads";

/**
 * Every transaction gets 50% gas headroom over the node's estimate. On the Ethereum fork a CCA bid that landed one
 * block later than it was estimated for (one more block to checkpoint) ran out of gas at exactly the estimate.
 * Unused gas is not charged.
 */
const headroom = (gas: bigint) => (gas * 3n) / 2n;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function send(request: any): Promise<Hex> {
  const pc = getPublicClient(C);
  const gas = await pc.estimateContractGas(request);
  return writeContract(C, { ...request, gas: headroom(gas) });
}

/** Sends the prepared LiquidityLauncher.multicall. */
export async function launch(account: Address, d: Deployment, data: Hex): Promise<Hex> {
  const gas = await estimateGas(C, { account, to: d.launcher, data });
  return sendTransaction(C, { account, to: d.launcher, data, gas: headroom(gas) });
}

export async function bid(account: Address, auction: Address, maxPriceQ96: bigint, amount: bigint): Promise<Hex> {
  const { request } = await simulateContract(C, {
    account,
    address: auction,
    abi: auctionAbi,
    functionName: "submitBid",
    args: [maxPriceQ96, amount, account, "0x"],
    value: amount,
  });
  return send(request);
}

/** Exits a bid after the auction. A failed auction (target not reached) always refunds in full through exitBid;
 *  a graduated one uses exitBid when the bid's max price is above the final price, otherwise the partial exit. */
export async function exit(
  c: PublicClient,
  account: Address,
  auction: Address,
  id: bigint,
  startBlock: bigint,
  maxPrice: bigint,
  finalPrice: bigint,
  graduated: boolean,
): Promise<Hex> {
  if (!graduated || maxPrice > finalPrice) {
    const { request } = await simulateContract(C, { account, address: auction, abi: auctionAbi, functionName: "exitBid", args: [id] });
    return send(request);
  }
  const h = await exitHints(c, auction, startBlock, maxPrice);
  const { request } = await simulateContract(C, {
    account,
    address: auction,
    abi: auctionAbi,
    functionName: "exitPartiallyFilledBid",
    args: [id, h.lastFullyFilled, h.outbid],
  });
  return send(request);
}

export async function claim(account: Address, auction: Address, id: bigint): Promise<Hex> {
  const { request } = await simulateContract(C, { account, address: auction, abi: auctionAbi, functionName: "claimTokens", args: [id] });
  return send(request);
}

/** Anyone may move the raise into the pool once the migration block is reached. */
export async function migrate(account: Address, d: Deployment, auction: Address): Promise<Hex> {
  const { request } = await simulateContract(C, { account, address: d.lbpStrategy, abi: strategyAbi, functionName: "migrate", args: [auction] });
  return send(request);
}

/** Anyone may push the pool's trading fees from the locked LP into the vault. */
export async function collectFees(account: Address, d: Deployment, tokenIds: bigint[]): Promise<Hex> {
  const { request } = await simulateContract(C, { account, address: d.feeSplitter, abi: splitterAbi, functionName: "collectFees", args: [tokenIds] });
  return send(request);
}

/** Only the token's creator (proven by the token's graffiti) can claim the fees the vault holds for it. */
export async function claimFees(account: Address, d: Deployment, tokenId: bigint): Promise<Hex> {
  const { request } = await simulateContract(C, { account, address: d.vault, abi: vaultAbi, functionName: "claim", args: [tokenId, 0n, 0n] });
  return send(request);
}

/** LBPStrategy v4.0.0: when the pool cannot be created, the recipient (the creator) arms a one-day timer… */
export async function requestRecovery(account: Address, d: Deployment, auction: Address): Promise<Hex> {
  const { request } = await simulateContract(C, { account, address: d.lbpStrategy, abi: strategyAbi, functionName: "requestRecovery", args: [auction] });
  return send(request);
}

/** …and after it, takes back the ETH raised (if any) and the LP half of the supply. */
export async function recover(account: Address, d: Deployment, auction: Address): Promise<Hex> {
  const { request } = await simulateContract(C, { account, address: d.lbpStrategy, abi: strategyAbi, functionName: "recover", args: [auction] });
  return send(request);
}

/** Human-readable reason from a failed simulation (custom errors decoded by viem). */
export function why(e: unknown): string {
  const m = e as { shortMessage?: string; message?: string; cause?: { data?: { errorName?: string } } };
  const name = m.cause?.data?.errorName;
  const map: Record<string, string> = {
    AuctionNotStarted: "The auction has not started yet.",
    AuctionIsOver: "The auction has ended.",
    AuctionIsNotOver: "The auction is still running.",
    NotClaimable: "Tokens are not claimable yet. Wait a few blocks after the auction ends.",
    BidMustBeAboveClearingPrice: "Your max price must be above the current price.",
    BidAmountTooSmall: "The amount is too small.",
    MigrationNotYetAllowed: "Too early to create the pool. Wait a few blocks.",
    InitializerNotRegistered: "The pool already exists, or this auction is not registered.",
    OnlyRecipient: "Only the wallet that launched this token can do this.",
    RecoveryNotYetAllowed: "The one-day wait is not over yet.",
    RecoveryAlreadyRequested: "Recovery was already requested.",
  };
  if (name && map[name]) return map[name];
  if (/rejected|denied/i.test(m.shortMessage ?? m.message ?? "")) return "You cancelled the transaction in your wallet.";
  if (/insufficient funds/i.test(m.message ?? "")) return "Not enough ETH in this wallet.";
  return m.shortMessage ?? "The transaction failed.";
}

/** One-time setup: deploys one of the two HEXTRACE Launch contracts through the public CREATE2 deployer. */
export async function deployOwn(account: Address, to: Address, data: Hex): Promise<Hex> {
  const gas = await estimateGas(C, { account, to, data });
  return sendTransaction(C, { account, to, data, gas: headroom(gas) });
}
