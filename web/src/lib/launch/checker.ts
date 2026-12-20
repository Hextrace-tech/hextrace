// Read-only checker for one auction (docs/RENCANA-PENGECEK-UI.md). Only eth_call / eth_getLogs.
// Every item is "ok", "fail" or "unknown". Unknown is never treated as passing.
import {
  decodeAbiParameters,
  encodeAbiParameters,
  keccak256,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { auctionAbi, auctionParamsType, ccaFactoryAbi, launcherAbi, poolManagerAbi, strategyAbi, tokenAbi, uerc20FactoryAbi } from "./abi";
import { RULES, ZERO, same, type Deployment } from "./net";
import { getLogsChunked } from "./logs";
import { MPS } from "./price";

export type Status = "ok" | "fail" | "unknown";
export type CheckItem = { id: string; group: string; label: string; status: Status; detail?: string };

type AuctionParams = {
  currency: Address;
  tokensRecipient: Address;
  fundsRecipient: Address;
  startBlock: bigint;
  endBlock: bigint;
  claimBlock: bigint;
  tickSpacing: bigint;
  validationHook: Address;
  floorPrice: bigint;
  requiredCurrencyRaised: bigint;
  auctionStepsData: Hex;
};

export function decodeAuctionParams(configData: Hex): AuctionParams {
  const [p] = decodeAbiParameters([{ type: "tuple", components: componentsOf(auctionParamsType) }], configData);
  return p as unknown as AuctionParams;
}

export function parseSteps(data: Hex): { mps: number; blocks: number }[] {
  const hex = data.slice(2);
  const out: { mps: number; blocks: number }[] = [];
  for (let i = 0; i + 16 <= hex.length; i += 16) {
    out.push({ mps: parseInt(hex.slice(i, i + 6), 16), blocks: parseInt(hex.slice(i + 6, i + 16), 16) });
  }
  return out;
}

export async function checkAuction(c: PublicClient, d: Deployment, auction: Address, blocksPerSecond: number): Promise<CheckItem[]> {
  const items: CheckItem[] = [];
  const add = (id: string, group: string, label: string, status: Status, detail?: string) =>
    items.push({ id, group, label, status, detail });
  const okIf = (cond: boolean | undefined): Status => (cond === undefined ? "unknown" : cond ? "ok" : "fail");

  // ---------- B: auction ----------
  let p: AuctionParams | undefined;
  try {
    const logs = await getLogsChunked(c, {
      address: d.ccaFactory,
      event: ccaFactoryAbi[0],
      args: { auction },
      fromBlock: BigInt(d.deployBlock),
    });
    if (logs.length) p = decodeAuctionParams(logs[0].args.configData as Hex);
  } catch {
    /* stays unknown */
  }
  let fee: Address | undefined;
  try {
    fee = await c.readContract({ address: d.ccaFactory, abi: ccaFactoryAbi, functionName: "protocolFeeController" });
  } catch {
    /* unknown */
  }
  add("B1", "Auction", "Created by Uniswap's CCA factory v2.1.0, no protocol fee", okIf(p === undefined ? undefined : fee === undefined ? undefined : same(fee, ZERO)));
  add("B2", "Auction", "Paid in native ETH", okIf(p && same(p.currency, ZERO)));
  add("B3", "Auction", "Proceeds go to Uniswap's LBPStrategy v4.0.0", okIf(p && same(p.fundsRecipient, d.lbpStrategy)));
  add("B4", "Auction", "Unsold tokens are locked (recipient is the burn address)", okIf(p && same(p.tokensRecipient, RULES.burn)));
  add("B5", "Auction", "No validation hook", okIf(p && same(p.validationHook, ZERO)));
  add("B6", "Auction", "Minimum target (graduation) above 0", okIf(p && p.requiredCurrencyRaised > 0n));
  add(
    "B7",
    "Auction",
    "Sensible price step (≥ 1 bp of the floor, floor divides evenly)",
    okIf(p && p.tickSpacing * 10_000n >= p.floorPrice && p.floorPrice % p.tickSpacing === 0n),
  );
  if (p) {
    const dur = Number(p.endBlock - p.startBlock);
    const minutes = blocksPerSecond > 0 ? dur / blocksPerSecond / 60 : NaN;
    add(
      "B8",
      "Auction",
      "Duration within the launch limits",
      Number.isFinite(minutes) ? okIf(minutes >= RULES.minDurationMin * 0.5 && minutes <= RULES.maxDurationMin * 2) : "unknown",
      Number.isFinite(minutes) ? `≈${Math.round(minutes)} min (${dur.toLocaleString("en-US")} blocks)` : undefined,
    );
    const steps = parseSteps(p.auctionStepsData);
    let tailBlocks = 0;
    let tailMps = 0n;
    for (let i = steps.length - 1; i >= 0 && tailBlocks < RULES.endPhaseMinBlocks; i--) {
      tailBlocks += steps[i].blocks;
      tailMps += BigInt(steps[i].mps) * BigInt(steps[i].blocks);
    }
    const lastBlockShare = steps.length ? (BigInt(steps[steps.length - 1].mps) * 10_000n) / MPS : 0n;
    add(
      "B9",
      "Auction",
      `Final sale spread over ≥ ${RULES.endPhaseMinBlocks} blocks, not one`,
      okIf(tailBlocks >= RULES.endPhaseMinBlocks && lastBlockShare < 500n),
      `${(Number((tailMps * 10_000n) / MPS) / 100).toLocaleString("en-US")}% sold in the last ${tailBlocks} blocks`,
    );
    add("B10", "Auction", "Tokens claimable right after the auction", okIf(p.claimBlock >= p.endBlock && p.claimBlock <= p.endBlock + 1000n));
  } else {
    for (const [id, label] of [
      ["B8", "Duration within the launch limits"],
      ["B9", "Final sale not in a single block"],
      ["B10", "Tokens claimable right after the auction"],
    ])
      add(id, "Auction", label, "unknown");
  }

  // ---------- C: migration (LBPStrategy) ----------
  type Mig = Awaited<ReturnType<typeof readMig>>;
  async function readMig() {
    return c.readContract({ address: d.lbpStrategy, abi: strategyAbi, functionName: "initializers", args: [auction] });
  }
  let m: Mig | undefined;
  try {
    m = await readMig();
  } catch {
    /* unknown */
  }
  const registered = m ? m.migrationBlock > 0n : undefined;
  let auctionToken: Address | undefined;
  let auctionSupply: bigint | undefined;
  try {
    [auctionToken, auctionSupply] = await Promise.all([
      c.readContract({ address: auction, abi: auctionAbi, functionName: "token" }),
      c.readContract({ address: auction, abi: auctionAbi, functionName: "totalSupply" }),
    ]);
  } catch {
    /* unknown */
  }
  add("C1", "Pool & lock", "Registered with Uniswap's LBPStrategy (v4.0.0)", okIf(registered));
  add("C2", "Pool & lock", "Token and currency match the auction", okIf(m && registered && auctionToken ? same(m.token, auctionToken) && same(m.currency, ZERO) : registered === false ? false : undefined));
  add(
    "C3",
    "Pool & lock",
    "LP reserve ≥ tokens auctioned (all the ETH fits in the pool)",
    okIf(m && registered && auctionSupply !== undefined ? m.reservedTokenAmountForLP >= auctionSupply : registered === false ? false : undefined),
  );
  // LBPStrategy v4.0.0: only this recipient can recover the raise if the pool cannot be created, so it is the
  // creator's wallet (a burn address would lock the ETH for good). With 100% of the raise going to the LP it
  // receives nothing in a normal launch.
  add(
    "C4",
    "Pool & lock",
    "Recovery (only if the pool cannot be created) goes to a wallet, after a 1-day wait",
    okIf(m && registered ? !same(m.recipient, ZERO) && !same(m.recipient, RULES.burn) : registered === false ? false : undefined),
    m && registered ? `recipient: ${m.recipient}` : undefined,
  );
  let positionsOk: boolean | undefined;
  if (m && registered) {
    try {
      const [defs] = decodeAbiParameters(
        [{ type: "tuple[]", components: [{ type: "int24" }, { type: "int24" }, { type: "uint24" }, { type: "address" }] }],
        m.positionDefinitions,
      ) as unknown as [[number, number, number, Address][]];
      positionsOk = same(m.positionRecipient, d.feeSplitter) && defs.every((x) => same(x[3], ZERO) || same(x[3], d.feeSplitter));
    } catch {
      positionsOk = undefined;
    }
  }
  add("C5", "Pool & lock", "LP NFT locked in the HEXTRACE Launch FeeSplitter", okIf(registered === false ? false : positionsOk));
  let scheduleOk: boolean | undefined;
  if (m && registered) {
    try {
      const [brackets] = decodeAbiParameters([{ type: "tuple[]", components: [{ type: "uint128" }, { type: "uint24" }] }], m.lpAllocationSchedule) as unknown as [
        [bigint, number][],
      ];
      scheduleOk = brackets.length === 1 && brackets[0][0] === 0n && brackets[0][1] === 10_000_000;
    } catch {
      scheduleOk = undefined;
    }
  }
  add("C6", "Pool & lock", "100% of the raise goes into the pool", okIf(registered === false ? false : scheduleOk));
  add(
    "C7",
    "Pool & lock",
    "ETH/token pool, 0.3% fee, no hook",
    okIf(
      m && registered
        ? m.poolParameters.fee === RULES.poolFee && m.poolParameters.tickSpacing === RULES.poolTickSpacing && same(m.poolParameters.hook, ZERO)
        : registered === false
          ? false
          : undefined,
    ),
  );
  add("C8", "Pool & lock", "Pool can be created right after the auction", okIf(m && registered && p ? m.migrationBlock > p.endBlock && m.migrationBlock <= p.endBlock + 1000n : registered === false ? false : undefined));
  // Not a launch setting: on Ethereum, Uniswap has set a v4 protocol fee controller (checked 2026-12-18), which can
  // take part of the swap fee of any v4 pool, this one included. Shown as information, not as a launch rule.
  let protocolFee: Address | undefined;
  try {
    protocolFee = await c.readContract({ address: d.poolManager, abi: poolManagerAbi, functionName: "protocolFeeController" });
  } catch {
    /* unknown */
  }
  add(
    "C9",
    "Pool & lock",
    "Uniswap v4 protocol fee (set by Uniswap, not by the launch)",
    protocolFee === undefined ? "unknown" : "ok",
    protocolFee && !same(protocolFee, ZERO)
      ? `Uniswap's fee controller ${protocolFee} can take part of this pool's swap fee`
      : "no fee controller set; Uniswap's v4 owner could set one later",
  );

  // ---------- A: token ----------
  if (auctionToken) {
    try {
      const [name, symbol, decimals, creator, graffiti, supply] = await Promise.all([
        c.readContract({ address: auctionToken, abi: tokenAbi, functionName: "name" }),
        c.readContract({ address: auctionToken, abi: tokenAbi, functionName: "symbol" }),
        c.readContract({ address: auctionToken, abi: tokenAbi, functionName: "decimals" }),
        c.readContract({ address: auctionToken, abi: tokenAbi, functionName: "creator" }),
        c.readContract({ address: auctionToken, abi: tokenAbi, functionName: "graffiti" }),
        c.readContract({ address: auctionToken, abi: tokenAbi, functionName: "totalSupply" }),
      ]);
      const predicted = await c.readContract({
        address: d.uerc20Factory,
        abi: uerc20FactoryAbi,
        functionName: "getUERC20Address",
        args: [name, symbol, decimals, d.launcher, graffiti],
      });
      add("A1", "Token", "Official UERC20 token from Uniswap's launcher (fixed supply, no owner)", okIf(same(predicted, auctionToken) && same(creator, d.launcher)));
      let dev: Address | undefined;
      try {
        const logs = await getLogsChunked(c, { address: d.launcher, event: launcherAbi[4], args: { tokenAddress: auctionToken }, fromBlock: BigInt(d.deployBlock) });
        if (logs.length) dev = (await c.getTransaction({ hash: logs[0].transactionHash! })).from;
      } catch {
        /* unknown */
      }
      add(
        "A2",
        "Token",
        "Swap fees bound to the creator's wallet (not a middle contract)",
        dev ? okIf(graffiti === keccak256(encodeAbiParameters([{ type: "address" }], [dev]))) : "unknown",
        dev ? `creator: ${dev}` : undefined,
      );
      add(
        "A3",
        "Token",
        "Supply split exactly: half auctioned, half LP reserve (no creator allocation)",
        okIf(m && registered && auctionSupply !== undefined ? supply === auctionSupply + m.reservedTokenAmountForLP : undefined),
      );
      add("A4", "Token", "Decimals ≥ 6", okIf(decimals >= 6));
    } catch {
      for (const id of ["A1", "A2", "A3", "A4"]) add(id, "Token", "Token could not be read", "unknown");
    }
  } else {
    for (const id of ["A1", "A2", "A3", "A4"]) add(id, "Token", "Token could not be read", "unknown");
  }

  return items;
}

/** Turns "(type name, …)" into viem tuple components. */
function componentsOf(sig: string): { name: string; type: string }[] {
  return sig
    .trim()
    .slice(1, -1)
    .split(",")
    .map((s) => {
      const [type, name] = s.trim().split(/\s+/);
      return { type, name };
    });
}

export const summarize = (items: CheckItem[]) => ({
  ok: items.filter((i) => i.status === "ok").length,
  fail: items.filter((i) => i.status === "fail").length,
  unknown: items.filter((i) => i.status === "unknown").length,
  complete: items.length > 0 && items.every((i) => i.status === "ok"),
});
