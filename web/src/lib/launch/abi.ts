// Minimal ABIs. Launcher and CCA from Uniswap's sources (CCA v2.1.0, LiquidityLauncher v3.2.0, same as LINTEL);
// LBPStrategy from its verified v4.0.0 source on Etherscan (apps/hextrace/launch/abi/LBPStrategy_v4_0_0.json).
import { parseAbi } from "viem";

const AUCTION_PARAMS =
  "(address currency, address tokensRecipient, address fundsRecipient, uint64 startBlock, uint64 endBlock, uint64 claimBlock, uint256 tickSpacing, address validationHook, uint256 floorPrice, uint128 requiredCurrencyRaised, bytes auctionStepsData)";
const MIGRATOR_PARAMS =
  "(address token, address currency, uint64 migrationBlock, uint128 reservedTokenAmountForLP, address recipient, address positionRecipient, (uint24 fee, int24 tickSpacing, address hook) poolParameters, bytes positionDefinitions, bytes lpAllocationSchedule)";
const POOL_KEY = "(address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks)";

export const auctionParamsType = AUCTION_PARAMS;
export const migratorParamsType = MIGRATOR_PARAMS;

export const launcherAbi = parseAbi([
  "function createToken(address factory, string name, string symbol, uint8 decimals, uint128 initialSupply, address recipient, bytes tokenData) payable returns (address)",
  `function distributeToken(address token, (address strategy, uint128 amount, bytes configData) distribution, bytes32 salt) payable`,
  "function multicall(bytes[] data) payable returns (bytes[] results)",
  "function getGraffiti(address originalCreator) pure returns (bytes32)",
  "event TokenCreated(address indexed tokenAddress)",
]);

export const uerc20FactoryAbi = parseAbi([
  "function getUERC20Address(string name, string symbol, uint8 decimals, address creator, bytes32 graffiti) view returns (address)",
]);

export const tokenAbi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function creator() view returns (address)",
  "function graffiti() view returns (bytes32)",
  "function tokenURI() view returns (string)",
  "function metadata() view returns (string description, string website, string image, bytes extraData)",
]);

export const ccaFactoryAbi = parseAbi([
  "event AuctionCreated(address indexed auction, address indexed token, uint256 amount, bytes configData)",
  "function protocolFeeController() view returns (address)",
]);

export const auctionAbi = parseAbi([
  "struct Bid { uint64 startBlock; uint24 startCumulativeMps; uint64 exitedBlock; uint256 maxPrice; address owner; uint256 amountQ96; uint256 tokensFilled; }",
  "struct Checkpoint { uint256 clearingPrice; uint256 currencyRaisedAtClearingPriceQ96X7; uint256 cumulativeMpsPerPrice; uint24 cumulativeMps; uint64 prev; uint64 next; }",
  "function token() view returns (address)",
  "function currency() view returns (address)",
  "function totalSupply() view returns (uint128)",
  "function startBlock() view returns (uint64)",
  "function endBlock() view returns (uint64)",
  "function claimBlock() view returns (uint64)",
  "function floorPrice() view returns (uint256)",
  "function tickSpacing() view returns (uint256)",
  "function clearingPrice() view returns (uint256)",
  "function currencyRaised() view returns (uint256)",
  "function totalCleared() view returns (uint256)",
  "function isGraduated() view returns (bool)",
  "function nextBidId() view returns (uint256)",
  "function lastCheckpointedBlock() view returns (uint64)",
  "function tokensRecipient() view returns (address)",
  "function fundsRecipient() view returns (address)",
  "function validationHook() view returns (address)",
  "function bids(uint256 bidId) view returns (Bid)",
  "function checkpoints(uint64 blockNumber) view returns (Checkpoint)",
  "function submitBid(uint256 maxPriceQ96, uint128 amount, address owner, bytes hookData) payable returns (uint256)",
  "function exitBid(uint256 bidId)",
  "function exitPartiallyFilledBid(uint256 bidId, uint64 lastFullyFilledCheckpointBlock, uint64 outbidBlock)",
  "function claimTokens(uint256 bidId)",
  "event BidSubmitted(uint256 indexed id, address indexed owner, uint256 priceQ96, uint128 amount)",
  "event BidExited(uint256 indexed bidId, address indexed owner, uint256 tokensFilled, uint256 currencyRefunded)",
  "event TokensClaimed(uint256 indexed bidId, address indexed owner, uint256 tokensFilled)",
  "event CheckpointUpdated(uint256 blockNumber, uint256 clearingPriceQ96, uint24 cumulativeMps)",
  "error AuctionNotStarted()",
  "error AuctionIsOver()",
  "error AuctionIsNotOver()",
  "error NotClaimable()",
  "error BidMustBeAboveClearingPrice()",
  "error BidAmountTooSmall()",
]);

export const lensAbi = parseAbi([
  "struct Checkpoint { uint256 clearingPrice; uint256 currencyRaisedAtClearingPriceQ96X7; uint256 cumulativeMpsPerPrice; uint24 cumulativeMps; uint64 prev; uint64 next; }",
  "struct AuctionState { Checkpoint checkpoint; uint256 currencyRaised; uint256 totalCleared; bool isGraduated; }",
  "function state(address auction) returns (AuctionState)",
]);

// LBPStrategy v4.0.0: a migration that fails now reverts; the recipient can then request recovery, wait
// RECOVERY_DELAY (1 day) and recover the raise and the LP tokens.
export const strategyAbi = parseAbi([
  `function initializers(address initializer) view returns (${MIGRATOR_PARAMS})`,
  "function migrate(address initializer)",
  "function requestRecovery(address initializer)",
  "function recover(address initializer)",
  "function recoveryTimestamps(address initializer) view returns (uint256)",
  "function RECOVERY_DELAY() view returns (uint256)",
  `event InitializerCreated(address indexed initializer, ${MIGRATOR_PARAMS} migrationParams)`,
  // `key` is indexed, so a log carries only its hash; read the key from the LP NFT (PositionManager).
  `event Migrated(address indexed initializer, ${POOL_KEY} indexed key, uint160 initialSqrtPriceX96, bytes plan)`,
  "event RecoveryRequested(address indexed initializer, uint256 recoveryTimestamp, bytes reason)",
  "event FundsRecovered(address indexed initializer, address indexed recipient, uint256 currencyAmount, uint256 tokenAmount)",
  "error MigrationNotYetAllowed(uint256 migrationBlock, uint256 currentBlock)",
  "error InitializerNotRegistered(address initializer)",
  "error OnlyRecipient(address caller, address recipient)",
  "error RecoveryNotYetAllowed(uint256 recoveryTimestamp, uint256 currentTimestamp)",
  "error RecoveryAlreadyRequested(address initializer, uint256 recoveryTimestamp)",
]);

export const posmAbi = parseAbi([
  "function nextTokenId() view returns (uint256)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  `function getPoolAndPositionInfo(uint256 tokenId) view returns (${POOL_KEY} poolKey, uint256 info)`,
  "event Transfer(address indexed from, address indexed to, uint256 indexed id)",
]);

export const poolManagerAbi = parseAbi(["function protocolFeeController() view returns (address)"]);

export const stateViewAbi = parseAbi(["function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)"]);

export const splitterAbi = parseAbi([
  "function collectFees(uint256[] tokenIds)",
  "function getSplits() view returns ((address recipient, uint16 nativeBps, uint16 tokenBps, bool useCallback)[])",
]);

export const vaultAbi = parseAbi([
  "function claim(uint256 tokenId, uint256 minCurrency0Amount, uint256 minCurrency1Amount)",
  "function amounts(uint256 tokenId) view returns (uint128 currency0Amount, uint128 currency1Amount)",
  "function ownerOf(uint256 tokenId) view returns (address)",
]);

/** Uniswap's InstantLaunchStrategy (liquidity-launcher v3.3.0), deployed by HEXTRACE Launch's setup. */
export const instantAbi = parseAbi([
  `event TokenLaunched(bytes32 indexed poolId, address indexed token, address indexed finalPositionRecipient, ${POOL_KEY} key)`,
  "event DistributionInitialized(address indexed distributor, address indexed token, uint256 totalSupply)",
  "function initialTick() view returns (int24)",
  "function feeSplitter() view returns (address)",
  "function beneficiaryVault() view returns (address)",
  "function TOTAL_SUPPLY() view returns (uint256)",
]);
