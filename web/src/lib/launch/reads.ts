// Chain reads for the pages. Everything comes from the contracts and their events; there is no server.
import { decodeEventLog, keccak256, encodeAbiParameters, hexToString, type Address, type Hex, type PublicClient } from "viem";
import { auctionAbi, ccaFactoryAbi, lensAbi, posmAbi, stateViewAbi, strategyAbi, tokenAbi, vaultAbi, instantAbi } from "./abi";
import { decodeAuctionParams } from "./checker";
import { ZERO, same, type Deployment } from "./net";
import { BLOCK_SECONDS, UNISWAP } from "./config";

const STATE_VIEW_ADDR = UNISWAP.stateView;
import { getLogsChunked } from "./logs";
import { imageFromTokenUri } from "./image";
import { xProfile } from "./plan";

/**
 * Head block and block speed. Ethereum makes one block per 12-second slot (a missed slot only makes a block later),
 * so the speed is that constant, not a measurement: a local fork whose clock was moved forward would skew one.
 */
export async function blockRate(c: PublicClient): Promise<{ head: bigint; perSecond: number }> {
  return { head: await c.getBlockNumber(), perSecond: 1 / BLOCK_SECONDS };
}

export type LaunchRow = {
  auction: Address;
  token: Address;
  name: string;
  symbol: string;
  /** The token's on-chain picture (a small data: URI), if it has a valid one. */
  image?: string;
  startBlock: bigint;
  endBlock: bigint;
  amount: bigint;
  createdBlock: bigint;
  floorPrice: bigint;
  required: bigint;
};

/**
 * HEXTRACE Launch auctions only. On Ethereum the CCA factory and LBPStrategy are shared by everyone (Uniswap's own
 * web app launches through them too), so a launch counts as ours when LBPStrategy registered it with its LP going to
 * the HEXTRACE Launch FeeSplitter. Other auctions are left out; HEXTRACE's live board reports on them separately.
 */
export async function listLaunches(c: PublicClient, d: Deployment): Promise<LaunchRow[]> {
  const createdEv = strategyAbi.find((x) => x.type === "event" && x.name === "InitializerCreated")!;
  const [registered, logs] = await Promise.all([
    getLogsChunked(c, { address: d.lbpStrategy, event: createdEv, fromBlock: BigInt(d.deployBlock) }),
    getLogsChunked(c, { address: d.ccaFactory, event: ccaFactoryAbi[0], fromBlock: BigInt(d.deployBlock) }),
  ]);
  const ours = new Set(
    registered
      .filter((r) => same((r.args.migrationParams as { positionRecipient: Address }).positionRecipient, d.feeSplitter))
      .map((r) => (r.args.initializer as Address).toLowerCase()),
  );
  const rows = await Promise.all(
    logs
      .filter((l) => ours.has((l.args.auction as Address).toLowerCase()))
      .map(async (l) => {
      const a = l.args as { auction: Address; token: Address; amount: bigint; configData: Hex };
      const p = decodeAuctionParams(a.configData);
      const [name, symbol, image] = await Promise.all([
        c.readContract({ address: a.token, abi: tokenAbi, functionName: "name" }).catch(() => "?"),
        c.readContract({ address: a.token, abi: tokenAbi, functionName: "symbol" }).catch(() => "?"),
        tokenImage(c, a.token),
      ]);
      return {
        auction: a.auction,
        token: a.token,
        name,
        symbol,
        image,
        startBlock: p.startBlock,
        endBlock: p.endBlock,
        amount: a.amount,
        createdBlock: l.blockNumber ?? BigInt(d.deployBlock),
        floorPrice: p.floorPrice,
        required: p.requiredCurrencyRaised,
      };
    }),
  );
  return rows.reverse();
}

export type LiveState = { clearingPrice: bigint; cumulativeMps: number; currencyRaised: bigint; totalCleared: bigint; isGraduated: boolean };

/** Current auction numbers. CCALens checkpoints in a simulated call, so they are fresh even when nobody bid this block. */
export async function liveState(c: PublicClient, d: Deployment, auction: Address): Promise<LiveState> {
  try {
    const { result } = await c.simulateContract({ address: d.ccaLens, abi: lensAbi, functionName: "state", args: [auction] });
    return {
      clearingPrice: result.checkpoint.clearingPrice,
      cumulativeMps: result.checkpoint.cumulativeMps,
      currencyRaised: result.currencyRaised,
      totalCleared: result.totalCleared,
      isGraduated: result.isGraduated,
    };
  } catch {
    const [clearingPrice, currencyRaised, totalCleared, isGraduated] = await Promise.all([
      c.readContract({ address: auction, abi: auctionAbi, functionName: "clearingPrice" }),
      c.readContract({ address: auction, abi: auctionAbi, functionName: "currencyRaised" }),
      c.readContract({ address: auction, abi: auctionAbi, functionName: "totalCleared" }),
      c.readContract({ address: auction, abi: auctionAbi, functionName: "isGraduated" }),
    ]);
    return { clearingPrice, cumulativeMps: 0, currencyRaised, totalCleared, isGraduated };
  }
}

export type LaunchLive = LaunchRow & { state: LiveState; migrated: boolean };

/** Every launch with its live numbers and whether its pool exists, plus how many pools were created with LP locked (for the home page). */
export async function launchesLive(c: PublicClient, d: Deployment): Promise<{ launches: LaunchLive[]; pools: number }> {
  const migratedEv = strategyAbi.find((x) => x.type === "event" && x.name === "Migrated")!;
  const [rows, migrated] = await Promise.all([
    listLaunches(c, d),
    getLogsChunked(c, { address: d.lbpStrategy, event: migratedEv, fromBlock: BigInt(d.deployBlock) }),
  ]);
  const done = new Set(migrated.map((m) => ((m.args as { initializer?: Address }).initializer ?? "").toLowerCase()));
  const launches = await Promise.all(
    rows.map(async (r) => ({ ...r, state: await liveState(c, d, r.auction), migrated: done.has(r.auction.toLowerCase()) })),
  );
  return { launches, pools: migrated.length };
}

/** A token's metadata never changes, so its picture is read once per page visit. */
const images = new Map<string, Promise<string | undefined>>();
export function tokenImage(c: PublicClient, token: Address): Promise<string | undefined> {
  const key = token.toLowerCase();
  let p = images.get(key);
  if (!p) {
    p = c
      .readContract({ address: token, abi: tokenAbi, functionName: "tokenURI" })
      .then(imageFromTokenUri)
      .catch(() => {
        images.delete(key); // a failed read is tried again next time
        return undefined;
      });
    images.set(key, p);
  }
  return p;
}

/** The creator's links from the token metadata: website (https only) and X profile (from extraData). Never trusted as more than text. */
export async function tokenLinks(c: PublicClient, token: Address): Promise<{ website?: string; x?: string }> {
  try {
    const [, website, , extra] = await c.readContract({ address: token, abi: tokenAbi, functionName: "metadata" });
    const out: { website?: string; x?: string } = {};
    try {
      const u = new URL(website);
      if (u.protocol === "https:") out.website = u.href;
    } catch {
      /* not a link */
    }
    try {
      const j = JSON.parse(hexToString(extra)) as { x?: unknown };
      if (typeof j.x === "string") out.x = xProfile(j.x) ?? undefined;
    } catch {
      /* empty, or written by another app in another format */
    }
    return out;
  } catch {
    return {};
  }
}

export type AuctionView = Awaited<ReturnType<typeof readAuction>>;

export async function readAuction(c: PublicClient, d: Deployment, auction: Address) {
  const [created] = await getLogsChunked(c, { address: d.ccaFactory, event: ccaFactoryAbi[0], args: { auction }, fromBlock: BigInt(d.deployBlock) });
  if (!created) throw new Error("This auction was not created by Uniswap's CCA factory.");
  const params = decodeAuctionParams((created.args as { configData: Hex }).configData);
  const token = (created.args as { token: Address }).token;
  const [name, symbol, totalSupply, creator, graffiti, nextBidId, migrator, image, links] = await Promise.all([
    c.readContract({ address: token, abi: tokenAbi, functionName: "name" }),
    c.readContract({ address: token, abi: tokenAbi, functionName: "symbol" }),
    c.readContract({ address: auction, abi: auctionAbi, functionName: "totalSupply" }),
    c.readContract({ address: token, abi: tokenAbi, functionName: "creator" }).catch(() => ZERO),
    c.readContract({ address: token, abi: tokenAbi, functionName: "graffiti" }).catch(() => "0x" as Hex),
    c.readContract({ address: auction, abi: auctionAbi, functionName: "nextBidId" }),
    c.readContract({ address: d.lbpStrategy, abi: strategyAbi, functionName: "initializers", args: [auction] }),
    tokenImage(c, token),
    tokenLinks(c, token),
  ]);
  const state = await liveState(c, d, auction);
  return { auction, token, name, symbol, image, links, totalSupply, creator, graffiti, nextBidId, params, migrator, state, createdBlock: created.blockNumber! };
}

/** Clearing price over time, from CheckpointUpdated events. */
export async function priceHistory(c: PublicClient, auction: Address, from: bigint) {
  const ev = auctionAbi.find((x) => x.type === "event" && x.name === "CheckpointUpdated")!;
  const logs = await getLogsChunked(c, { address: auction, event: ev, fromBlock: from });
  return logs.map((l) => {
    const a = l.args as unknown as { blockNumber: bigint; clearingPriceQ96: bigint; cumulativeMps: number };
    return { block: a.blockNumber, price: a.clearingPriceQ96, mps: a.cumulativeMps };
  });
}

export type MyBid = {
  id: bigint;
  startBlock: bigint;
  exitedBlock: bigint;
  maxPrice: bigint;
  amount: bigint;
  tokensFilled: bigint;
  claimed: boolean;
  /** From BidExited: tokens bought and ETH returned (bids() zeroes tokensFilled after a claim). */
  exit?: { tokens: bigint; refund: bigint };
};

export async function myBids(c: PublicClient, auction: Address, owner: Address, from: bigint): Promise<MyBid[]> {
  const ev = auctionAbi.find((x) => x.type === "event" && x.name === "BidSubmitted")!;
  const claimedEv = auctionAbi.find((x) => x.type === "event" && x.name === "TokensClaimed")!;
  const exitedEv = auctionAbi.find((x) => x.type === "event" && x.name === "BidExited")!;
  const [logs, claims, exits] = await Promise.all([
    getLogsChunked(c, { address: auction, event: ev, args: { owner }, fromBlock: from }),
    getLogsChunked(c, { address: auction, event: claimedEv, args: { owner }, fromBlock: from }),
    getLogsChunked(c, { address: auction, event: exitedEv, args: { owner }, fromBlock: from }),
  ]);
  const claimedIds = new Set(claims.map((l) => String((l.args as { bidId: bigint }).bidId)));
  const exitOf = new Map(
    exits.map((l) => {
      const a = l.args as { bidId: bigint; tokensFilled: bigint; currencyRefunded: bigint };
      return [String(a.bidId), { tokens: a.tokensFilled, refund: a.currencyRefunded }];
    }),
  );
  return Promise.all(
    logs.map(async (l) => {
      const id = (l.args as { id: bigint }).id;
      const b = await c.readContract({ address: auction, abi: auctionAbi, functionName: "bids", args: [id] });
      return {
        id,
        startBlock: b.startBlock,
        exitedBlock: b.exitedBlock,
        maxPrice: b.maxPrice,
        amount: (l.args as { amount: bigint }).amount,
        tokensFilled: b.tokensFilled,
        claimed: claimedIds.has(String(id)),
        exit: exitOf.get(String(id)),
      };
    }),
  );
}

export type PublicBid = { id: bigint; owner: Address; maxPrice: bigint; amount: bigint; block: bigint; tx: Hex };

/** Every bid in one auction, newest first, straight from its BidSubmitted events: the public record of who bid what. */
export async function allBids(c: PublicClient, auction: Address, from: bigint): Promise<PublicBid[]> {
  const ev = auctionAbi.find((x) => x.type === "event" && x.name === "BidSubmitted")!;
  const logs = await getLogsChunked(c, { address: auction, event: ev, fromBlock: from });
  return logs
    .map((l) => {
      const a = l.args as { id: bigint; owner: Address; priceQ96: bigint; amount: bigint };
      return { id: a.id, owner: a.owner, maxPrice: a.priceQ96, amount: a.amount, block: l.blockNumber ?? 0n, tx: l.transactionHash as Hex };
    })
    .sort((x, y) => (x.id > y.id ? -1 : 1));
}

/** Checkpoint hints for exitPartiallyFilledBid: walk the checkpoint list from the bid's start block. */
export async function exitHints(c: PublicClient, auction: Address, startBlock: bigint, maxPrice: bigint) {
  let lastFullyFilled = 0n;
  let outbid = 0n;
  const last = await c.readContract({ address: auction, abi: auctionAbi, functionName: "lastCheckpointedBlock" });
  let blk = startBlock;
  for (let guard = 0; blk !== 0n && guard < 5000; guard++) {
    const cp = await c.readContract({ address: auction, abi: auctionAbi, functionName: "checkpoints", args: [blk] });
    if (cp.clearingPrice < maxPrice) lastFullyFilled = blk;
    if (cp.clearingPrice > maxPrice && outbid === 0n) outbid = blk;
    if (blk === last || cp.next === 0n || cp.next === blk) break;
    blk = cp.next;
  }
  return { lastFullyFilled, outbid };
}

export type PoolInfo = {
  migrated: boolean;
  /** LBPStrategy v4: migration failed and the creator asked to recover the funds (unlocks after RECOVERY_DELAY). */
  failed: boolean;
  recoveryAt?: bigint;
  recovered: boolean;
  txHash?: Hex;
  tokenIds: bigint[];
  poolKey?: { currency0: Address; currency1: Address; fee: number; tickSpacing: number; hooks: Address };
  poolId?: Hex;
  lockedInSplitter: boolean;
  feesForDev: { hype: bigint; token: bigint };
};

export async function readPool(c: PublicClient, d: Deployment, auction: Address, from: bigint): Promise<PoolInfo> {
  const migratedEv = strategyAbi.find((x) => x.type === "event" && x.name === "Migrated")!;
  const requestedEv = strategyAbi.find((x) => x.type === "event" && x.name === "RecoveryRequested")!;
  const recoveredEv = strategyAbi.find((x) => x.type === "event" && x.name === "FundsRecovered")!;
  const [ok, bad, done] = await Promise.all([
    getLogsChunked(c, { address: d.lbpStrategy, event: migratedEv, args: { initializer: auction }, fromBlock: from }),
    getLogsChunked(c, { address: d.lbpStrategy, event: requestedEv, args: { initializer: auction }, fromBlock: from }),
    getLogsChunked(c, { address: d.lbpStrategy, event: recoveredEv, args: { initializer: auction }, fromBlock: from }),
  ]);
  const info: PoolInfo = {
    migrated: ok.length > 0,
    failed: bad.length > 0,
    recoveryAt: bad.length ? (bad[0].args.recoveryTimestamp as bigint) : undefined,
    recovered: done.length > 0,
    tokenIds: [],
    lockedInSplitter: false,
    feesForDev: { hype: 0n, token: 0n },
  };
  if (!ok.length) return info;
  info.txHash = ok[0].transactionHash as Hex;
  // The LP NFTs minted in the migration transaction: PositionManager Transfer(0x0 → FeeSplitter).
  const receipt = await c.getTransactionReceipt({ hash: info.txHash });
  for (const log of receipt.logs) {
    if (!same(log.address, d.positionManager)) continue;
    try {
      const ev = decodeEventLog({ abi: posmAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "Transfer" && same(ev.args.from, ZERO)) info.tokenIds.push(ev.args.id);
    } catch {
      /* other PositionManager events */
    }
  }
  if (info.tokenIds.length) {
    const [pk] = await c.readContract({ address: d.positionManager, abi: posmAbi, functionName: "getPoolAndPositionInfo", args: [info.tokenIds[0]] });
    info.poolKey = pk as PoolInfo["poolKey"];
    info.poolId = keccak256(
      encodeAbiParameters(
        [{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }],
        [pk.currency0, pk.currency1, pk.fee, pk.tickSpacing, pk.hooks],
      ),
    );
    const owners = await Promise.all(info.tokenIds.map((id) => c.readContract({ address: d.positionManager, abi: posmAbi, functionName: "ownerOf", args: [id] })));
    info.lockedInSplitter = owners.every((o) => same(o, d.feeSplitter));
    const amounts = await Promise.all(info.tokenIds.map((id) => c.readContract({ address: d.vault, abi: vaultAbi, functionName: "amounts", args: [id] })));
    for (const [a0, a1] of amounts) {
      info.feesForDev.hype += a0;
      info.feesForDev.token += a1;
    }
  }
  return info;
}

export async function poolPrice(c: PublicClient, stateView: Address, poolId: Hex): Promise<bigint> {
  const [sqrt] = await c.readContract({ address: stateView, abi: stateViewAbi, functionName: "getSlot0", args: [poolId] });
  return sqrt;
}


// ---------- instant launches ----------

export type InstantRow = {
  token: Address;
  name: string;
  symbol: string;
  image?: string;
  poolId: Hex;
  key: { currency0: Address; currency1: Address; fee: number; tickSpacing: number; hooks: Address };
  block: bigint;
  tx: Hex;
  creator?: Address;
  /** Current pool price (sqrtPriceX96), or 0 if it could not be read. */
  sqrtPriceX96: bigint;
};

/** Every instant launch made through HEXTRACE Launch's InstantLaunchStrategy, newest first. */
export async function listInstant(c: PublicClient, d: Deployment, token?: Address): Promise<InstantRow[]> {
  const ev = instantAbi.find((x) => x.type === "event" && x.name === "TokenLaunched")!;
  const logs = await getLogsChunked(c, { address: d.instant, event: ev, ...(token ? { args: { token } } : {}), fromBlock: BigInt(d.deployBlock) });
  const rows = await Promise.all(
    logs.map(async (l) => {
      const a = l.args as { poolId: Hex; token: Address; key: InstantRow["key"] };
      const [name, symbol, image, slot0] = await Promise.all([
        c.readContract({ address: a.token, abi: tokenAbi, functionName: "name" }).catch(() => "?"),
        c.readContract({ address: a.token, abi: tokenAbi, functionName: "symbol" }).catch(() => "?"),
        tokenImage(c, a.token),
        c.readContract({ address: STATE_VIEW_ADDR, abi: stateViewAbi, functionName: "getSlot0", args: [a.poolId] }).catch(() => [0n] as const),
      ]);
      return { token: a.token, name, symbol, image, poolId: a.poolId, key: a.key, block: l.blockNumber ?? 0n, tx: l.transactionHash as Hex, sqrtPriceX96: slot0[0] as bigint };
    }),
  );
  return rows.reverse();
}

/** The LP NFT an instant launch minted to the FeeSplitter, and the fees the vault holds for its creator. */
export async function instantPosition(c: PublicClient, d: Deployment, tx: Hex): Promise<{ tokenId?: bigint; beneficiary?: Address; fees: { eth: bigint; token: bigint } }> {
  const receipt = await c.getTransactionReceipt({ hash: tx });
  let tokenId: bigint | undefined;
  for (const log of receipt.logs) {
    if (!same(log.address, d.positionManager)) continue;
    try {
      const ev = decodeEventLog({ abi: posmAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "Transfer" && same(ev.args.to, d.feeSplitter)) tokenId = ev.args.id;
    } catch {
      /* other PositionManager events */
    }
  }
  if (tokenId === undefined) return { fees: { eth: 0n, token: 0n } };
  const [amounts, beneficiary] = await Promise.all([
    c.readContract({ address: d.vault, abi: vaultAbi, functionName: "amounts", args: [tokenId] }),
    c.readContract({ address: d.vault, abi: vaultAbi, functionName: "ownerOf", args: [tokenId] }).catch(() => undefined),
  ]);
  return { tokenId, beneficiary, fees: { eth: amounts[0], token: amounts[1] } };
}

// ---------- one creator's launches ----------

export type MyLaunch = {
  kind: "sale" | "instant";
  token: Address;
  symbol: string;
  name: string;
  image?: string;
  href: string;
  /** For a sale: its phase; for an instant launch: always trading. */
  status: { tone: "sea" | "gold" | "ember" | "mist"; label: string };
  block: bigint;
  /** LP NFTs held by the FeeSplitter for this launch (none before a sale's pool exists). */
  tokenIds: bigint[];
  /** Fees already moved into the vault for this creator. */
  fees: { eth: bigint; token: bigint };
  sale?: { auction: Address; raised: bigint; target: bigint; graduated: boolean; migrated: boolean; endBlock: bigint };
};

/**
 * Every HEXTRACE Launch token this wallet created, both kinds. The token itself proves it: UERC20 stores the
 * launcher's graffiti for the wallet that called it, keccak256(abi.encode(creator)), and that can not be faked.
 */
export async function myLaunches(c: PublicClient, d: Deployment, owner: Address, head?: bigint): Promise<MyLaunch[]> {
  const mine = keccak256(encodeAbiParameters([{ type: "address" }], [owner]));
  const [sales, instants] = await Promise.all([launchesLive(c, d), listInstant(c, d)]);
  const isMine = (token: Address) =>
    c
      .readContract({ address: token, abi: tokenAbi, functionName: "graffiti" })
      .then((g) => g === mine)
      .catch(() => false);
  const out: MyLaunch[] = [];
  await Promise.all([
    ...sales.launches.map(async (l) => {
      if (!(await isMine(l.token))) return;
      const ended = head !== undefined && head >= l.endBlock;
      const pool = ended && l.state.isGraduated ? await readPool(c, d, l.auction, l.endBlock).catch(() => undefined) : undefined;
      const status =
        head === undefined
          ? { tone: "mist" as const, label: "…" }
          : head < l.startBlock
            ? { tone: "mist" as const, label: "Sale opens soon" }
            : head < l.endBlock
              ? { tone: "gold" as const, label: "Sale live" }
              : !l.state.isGraduated
                ? { tone: "ember" as const, label: "Target missed" }
                : pool?.migrated
                  ? { tone: "sea" as const, label: "Trading" }
                  : { tone: "sea" as const, label: "Target reached" };
      out.push({
        kind: "sale",
        token: l.token,
        symbol: l.symbol,
        name: l.name,
        image: l.image,
        href: `/launchpad/auction?a=${l.auction}`,
        status,
        block: l.createdBlock,
        tokenIds: pool?.tokenIds ?? [],
        fees: { eth: pool?.feesForDev.hype ?? 0n, token: pool?.feesForDev.token ?? 0n },
        sale: { auction: l.auction, raised: l.state.currencyRaised, target: l.required, graduated: l.state.isGraduated, migrated: !!pool?.migrated, endBlock: l.endBlock },
      });
    }),
    ...instants.map(async (l) => {
      if (!(await isMine(l.token))) return;
      const pos = await instantPosition(c, d, l.tx).catch(() => undefined);
      out.push({
        kind: "instant",
        token: l.token,
        symbol: l.symbol,
        name: l.name,
        image: l.image,
        href: `/launchpad/token?t=${l.token}`,
        status: { tone: "sea", label: "Trading" },
        block: l.block,
        tokenIds: pos?.tokenId !== undefined ? [pos.tokenId] : [],
        fees: { eth: pos?.fees.eth ?? 0n, token: pos?.fees.token ?? 0n },
      });
    }),
  ]);
  return out.sort((a, b) => Number(b.block - a.block));
}
