// Turns the "Launch a token" form into the exact calldata for LiquidityLauncher.multicall (ported from LINTEL).
// The rules are fixed here, not chosen by the creator: 50/50 split, 100% of the raise into a full-range LP,
// LP NFT to the FeeSplitter (locked for good), unsold tokens burned, 0.3% pool, no hook, no HEXTRACE fee.
// The creator's wallet is the migration recipient: with LBPStrategy v4.0.0 only the recipient can recover the
// raise if the pool cannot be created, so a burn address there would lock the ETH forever.
import { encodeAbiParameters, encodeFunctionData, parseUnits, stringToHex, type Address, type Hex } from "viem";
import { auctionParamsType, launcherAbi, migratorParamsType } from "./abi.ts";
import { INSTANT, OWN, RULES, UNISWAP, ZERO } from "./config.ts";
import { isTokenImage } from "./image.ts";
import { MPS, Q96 } from "./price.ts";

export type LaunchForm = {
  name: string;
  symbol: string;
  description: string;
  website: string;
  image: string; // a data: URI made by shrinkImage, or ""
  x: string; // X (Twitter) handle or profile link, as typed
  supply: string; // whole tokens
  floorPrice: string; // ETH per token
  minRaise: string; // ETH
  durationMin: string;
  startInMin: string;
};

export type LaunchPlan = {
  supply: bigint;
  auctionSupply: bigint;
  lpReserve: bigint;
  floorQ96: bigint;
  tickSpacing: bigint;
  minRaise: bigint;
  startBlock: bigint;
  endBlock: bigint;
  claimBlock: bigint;
  migrationBlock: bigint;
  durationBlocks: bigint;
  endPhaseBlocks: bigint;
  steps: Hex;
  stepsList: { mps: number; blocks: number }[];
};

/** A problem with one field of the form ("chain" when the block speed is not known yet). */
export type PlanError = { field: keyof LaunchForm | "chain"; msg: string };
export type PlanResult = { ok: true; plan: LaunchPlan } | { ok: false; errors: PlanError[] };

const MIN_FLOOR_Q96 = (1n << 32n) + 1n; // CCA v2: MIN_FLOOR_PRICE
const MAX_SUPPLY = 1n << 100n; // CCA: max total supply (wei)
const FULL_RANGE = 887272;

/** Validates the form against the launch rules and computes every on-chain parameter. */
export function plan(f: LaunchForm, head: bigint, blocksPerSecond: number): PlanResult {
  const errors: PlanError[] = [];
  const err = (field: PlanError["field"], msg: string) => errors.push({ field, msg });
  if (!f.name.trim() || f.name.length > 40) err("name", "Enter a name, up to 40 characters.");
  if (!/^[A-Za-z0-9]{1,11}$/.test(f.symbol)) err("symbol", "1–11 letters or digits, no spaces.");

  let supply = 0n;
  if (!/^\d+$/.test(f.supply.trim())) err("supply", "Use a whole number.");
  else supply = BigInt(f.supply.trim()) * 10n ** 18n;
  if (supply > 0n && (supply < 1000n * 10n ** 18n || supply > MAX_SUPPLY)) err("supply", "Between 1,000 and about 1 trillion tokens.");

  let floorQ96 = 0n;
  try {
    const perToken = parseUnits(f.floorPrice.replace(",", ".").trim() || "0", 18);
    floorQ96 = (perToken * Q96) / 10n ** 18n;
  } catch {
    err("floorPrice", "Enter a price in ETH, e.g. 0.0000001.");
  }
  // Tick = 1% of floor; floor must be an exact multiple of the tick.
  let tickSpacing = floorQ96 / BigInt(RULES.tickBpsOfFloor);
  floorQ96 = tickSpacing * BigInt(RULES.tickBpsOfFloor);
  if (floorQ96 < MIN_FLOOR_Q96 || tickSpacing < 2n) err("floorPrice", "Too small for the auction contract. Raise the starting price.");

  let minRaise = 0n;
  try {
    minRaise = parseUnits(f.minRaise.replace(",", ".").trim() || "0", 18);
  } catch {
    err("minRaise", "Enter an amount in ETH.");
  }
  if (minRaise <= 0n) err("minRaise", "The target must be more than 0 ETH.");

  const durationMin = Number(f.durationMin);
  const startInMin = Number(f.startInMin);
  if (!Number.isFinite(durationMin) || durationMin < RULES.minDurationMin || durationMin > RULES.maxDurationMin)
    err("durationMin", `Between ${RULES.minDurationMin} minutes and 7 days.`);
  if (!Number.isFinite(startInMin) || startInMin < 2 || startInMin > 7 * 24 * 60) err("startInMin", "At least 2 minutes from now, at most 7 days.");
  if (!(blocksPerSecond > 0)) err("chain", "Reading the block speed. One moment.");

  const auctionSupply = supply / 2n;
  const lpReserve = supply - auctionSupply; // LP reserve ≥ auctioned supply, so all the ETH fits in the LP
  if (auctionSupply > 0n && minRaise > 0n && floorQ96 > 0n) {
    const maxAtFloor = (auctionSupply * floorQ96) / Q96;
    if (minRaise > maxAtFloor * 100n) err("minRaise", "Far above what the auction can raise at this supply and starting price.");
  }
  if (f.image && !isTokenImage(f.image)) err("image", "This picture cannot be stored. Choose it again.");
  if ((f.x ?? "").trim() && !xProfile(f.x ?? "")) err("x", "Enter an X handle like @name or a link like x.com/name.");
  if (errors.length) return { ok: false, errors };

  const durationBlocks = BigInt(Math.round(durationMin * 60 * blocksPerSecond));
  const startBlock = head + BigInt(Math.round(startInMin * 60 * blocksPerSecond));
  let endPhaseBlocks = durationBlocks / 10n;
  if (endPhaseBlocks < BigInt(RULES.endPhaseMinBlocks)) endPhaseBlocks = BigInt(RULES.endPhaseMinBlocks);
  if (endPhaseBlocks > durationBlocks / 2n) endPhaseBlocks = durationBlocks / 2n;
  const mainBlocks = durationBlocks - endPhaseBlocks;

  // Steps must sum to exactly 100% (1e7 mps). Main phase: 85%, end phase: 15%, remainder in the very last block.
  const endShare = (MPS * BigInt(RULES.endPhaseBps)) / 10_000n;
  const a = (MPS - endShare) / mainBlocks;
  const b = endShare / endPhaseBlocks;
  const rest = MPS - a * mainBlocks - b * endPhaseBlocks;
  const stepsList = [
    { mps: Number(a), blocks: Number(mainBlocks) },
    { mps: Number(b), blocks: Number(endPhaseBlocks - 1n) },
    { mps: Number(b + rest), blocks: 1 },
  ].filter((s) => s.blocks > 0);
  const steps = ("0x" +
    stepsList.map((s) => s.mps.toString(16).padStart(6, "0") + s.blocks.toString(16).padStart(10, "0")).join("")) as Hex;

  const endBlock = startBlock + durationBlocks;
  return {
    ok: true,
    plan: {
      supply,
      auctionSupply,
      lpReserve,
      floorQ96,
      tickSpacing,
      minRaise,
      startBlock,
      endBlock,
      claimBlock: endBlock + BigInt(RULES.claimDelayBlocks),
      migrationBlock: endBlock + BigInt(RULES.migrationDelayBlocks),
      durationBlocks,
      endPhaseBlocks,
      steps,
      stepsList,
    },
  };
}

/** "@name", "name", "x.com/name" or "https://twitter.com/name" → "https://x.com/name"; null if it is not a handle. */
export function xProfile(text: string): string | null {
  const t = (text ?? "").trim().replace(/^https?:\/\//i, "").replace(/^(www\.)?(x|twitter)\.com\//i, "").replace(/^@/, "").replace(/\/+$/, "");
  return /^[A-Za-z0-9_]{1,15}$/.test(t) ? `https://x.com/${t}` : null;
}

/**
 * The UERC20 metadata: (description, website, image, extraData). tokenURI() renders the first three as JSON;
 * extraData is free for applications and readable through token.metadata(). The creator's X profile goes
 * there as UTF-8 JSON, {"x":"https://x.com/name"}, so any other app can read it too.
 */
function tokenData(f: LaunchForm): Hex {
  const x = xProfile(f.x ?? "");
  const extra = x ? stringToHex(JSON.stringify({ x })) : "0x";
  return encodeAbiParameters(
    [{ type: "tuple", components: [{ type: "string" }, { type: "string" }, { type: "string" }, { type: "bytes" }] }],
    [[f.description.trim(), f.website.trim(), f.image.trim(), extra]],
  );
}

/** Builds the two-call multicall: create the token into the launcher, then hand it to LBPStrategy. */
export function launchCalldata(f: LaunchForm, p: LaunchPlan, creator: Address, token: Address): Hex {
  const auctionParams = encodeAbiParameters(
    [{ type: "tuple", components: tupleOf(auctionParamsType) }],
    [
      {
        currency: ZERO,
        tokensRecipient: RULES.burn,
        fundsRecipient: UNISWAP.lbpStrategy,
        startBlock: p.startBlock,
        endBlock: p.endBlock,
        claimBlock: p.claimBlock,
        tickSpacing: p.tickSpacing,
        validationHook: ZERO,
        floorPrice: p.floorQ96,
        requiredCurrencyRaised: p.minRaise,
        auctionStepsData: p.steps,
      },
    ],
  );
  const positions = encodeAbiParameters(
    [{ type: "tuple[]", components: [{ type: "int24" }, { type: "int24" }, { type: "uint24" }, { type: "address" }] }],
    [[[-FULL_RANGE, FULL_RANGE, 10_000_000, ZERO]]],
  );
  const schedule = encodeAbiParameters([{ type: "tuple[]", components: [{ type: "uint128" }, { type: "uint24" }] }], [[[0n, 10_000_000]]]);
  const migrator = {
    token,
    currency: ZERO,
    migrationBlock: p.migrationBlock,
    reservedTokenAmountForLP: p.lpReserve,
    recipient: creator,
    positionRecipient: OWN.feeSplitter.address,
    poolParameters: { fee: RULES.poolFee, tickSpacing: RULES.poolTickSpacing, hook: ZERO },
    positionDefinitions: positions,
    lpAllocationSchedule: schedule,
  };
  const config = encodeAbiParameters(
    [{ type: "tuple", components: tupleOf(migratorParamsType) }, { type: "bytes" }],
    [migrator, auctionParams],
  );
  const create = encodeFunctionData({
    abi: launcherAbi,
    functionName: "createToken",
    args: [UNISWAP.uerc20Factory, f.name.trim(), f.symbol.trim(), 18, p.supply, UNISWAP.launcher, tokenData(f)],
  });
  const distribute = encodeFunctionData({
    abi: launcherAbi,
    functionName: "distributeToken",
    args: [token, { strategy: UNISWAP.lbpStrategy, amount: p.supply, configData: config }, `0x${"0".repeat(64)}`],
  });
  return encodeFunctionData({ abi: launcherAbi, functionName: "multicall", args: [[create, distribute]] });
}

/** Parses "(type name, type name, (…) name, …)" into viem ABI tuple components. */
function tupleOf(sig: string): { name: string; type: string; components?: ReturnType<typeof tupleOf> }[] {
  const inner = sig.trim().slice(1, -1);
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of inner) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.map((p) => {
    if (p.startsWith("(")) {
      const close = p.lastIndexOf(")");
      return { type: "tuple", name: p.slice(close + 1).trim(), components: tupleOf(p.slice(0, close + 1)) };
    }
    const [type, name] = p.split(/\s+/);
    return { type, name };
  });
}

// ---------- instant launch ----------

export type InstantForm = Pick<LaunchForm, "name" | "symbol" | "description" | "website" | "image" | "x">;

/** Same token rules as the auction form; the supply is fixed at 1,000,000,000 by Uniswap's InstantLaunchStrategy. */
export function checkInstant(f: InstantForm): PlanError[] {
  const errors: PlanError[] = [];
  if (!f.name.trim() || f.name.length > 40) errors.push({ field: "name", msg: "Enter a name, up to 40 characters." });
  if (!/^[A-Za-z0-9]{1,11}$/.test(f.symbol)) errors.push({ field: "symbol", msg: "1–11 letters or digits, no spaces." });
  if (f.image && !isTokenImage(f.image)) errors.push({ field: "image", msg: "This picture cannot be stored. Choose it again." });
  if ((f.x ?? "").trim() && !xProfile(f.x ?? "")) errors.push({ field: "x", msg: "Enter an X handle like @name or a link like x.com/name." });
  return errors;
}

/**
 * Create the token into the launcher, then hand all of it to InstantLaunchStrategy: it opens the ETH/token pool and
 * locks the whole supply there as LP in the FeeSplitter, registering the creator as the fee beneficiary.
 */
export function instantCalldata(f: InstantForm, creator: Address, token: Address): Hex {
  const create = encodeFunctionData({
    abi: launcherAbi,
    functionName: "createToken",
    args: [UNISWAP.uerc20Factory, f.name.trim(), f.symbol.trim(), 18, INSTANT.supply, UNISWAP.launcher, tokenData({ ...f, supply: "", floorPrice: "", minRaise: "", durationMin: "", startInMin: "" })],
  });
  const distribute = encodeFunctionData({
    abi: launcherAbi,
    functionName: "distributeToken",
    args: [token, { strategy: OWN.instant.address, amount: INSTANT.supply, configData: encodeAbiParameters([{ type: "address" }], [creator]) }, `0x${"0".repeat(64)}`],
  });
  return encodeFunctionData({ abi: launcherAbi, functionName: "multicall", args: [[create, distribute]] });
}
