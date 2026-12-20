// The phases of a Uniswap CCA sale that are worth one message each, from its state at the current block.
// The state comes from the web app's /api/bot/sale (the same reads the sale page uses).

export type SaleState = {
  head: string;
  startBlock: string;
  endBlock: string;
  claimBlock: string;
  raised: string;
  target: string | null;
  graduated: boolean;
  migrated: boolean;
};

/** About 10 minutes of blocks: "ending" fires once the sale is this close to its end. */
export const ENDING_BLOCKS = 50n;

/** Every phase that is true now, in the order they happen. Each one is announced once per sale. */
export function salePhases(s: SaleState): string[] {
  const head = BigInt(s.head);
  const start = BigInt(s.startBlock);
  const end = BigInt(s.endBlock);
  const out: string[] = [];
  if (head >= start) out.push("open");
  if (head >= start && head < end && end - head <= ENDING_BLOCKS) out.push("ending");
  if (head >= end) out.push(s.graduated ? "ended-ok" : "ended-miss");
  if (s.graduated && head >= BigInt(s.claimBlock)) out.push("claim");
  if (s.migrated) out.push("pool");
  return out;
}

/**
 * The phases to announce now: true now and not announced before. The first time a sale is seen, everything already
 * true is recorded without a message (someone who starts watching a sale that is open needs no "the sale is open").
 */
export function newPhases(s: SaleState, sent: Set<string>, firstLook: boolean): { announce: string[]; record: string[] } {
  const now = salePhases(s).filter((p) => !sent.has(p));
  return firstLook ? { announce: [], record: now } : { announce: now, record: now };
}
