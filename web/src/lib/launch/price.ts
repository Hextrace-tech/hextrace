// Prices in CCA are Q96 fixed point: ETH-wei per token-wei, times 2^96. Both sides have 18 decimals here,
// so "ETH per token" = priceQ96 / 2^96. Display rounds down so a shown number is never more than the real one.
import { formatUnits, parseUnits } from "viem";

export const Q96 = 1n << 96n;
export const MPS = 10_000_000n; // 100% of supply in CCA's milli-basis-points
const SCALE = 10n ** 18n;

/** ETH-per-token decimal string → Q96 price. Returns null for input that is not a plain positive number. */
export function priceToQ96(text: string): bigint | null {
  const t = text.replace(/,/g, ".").trim();
  if (!/^\d*\.?\d*$/.test(t) || t === "" || t === ".") return null;
  const v = parseUnits(t, 18); // ETH per token, 18-dec fixed
  if (v <= 0n) return null;
  return (v * Q96) / SCALE;
}

/** Q96 price → ETH per token, as a number for display only. */
export function q96ToNumber(q: bigint): number {
  return Number((q * SCALE) / Q96) / 1e18;
}

/** Q96 price → readable ETH-per-token string in plain decimals ("0.0000052"), never scientific notation. */
export function fmtPrice(q: bigint): string {
  const n = q96ToNumber(q);
  if (n === 0) return "0";
  return n.toLocaleString("en-US", { maximumSignificantDigits: 4, maximumFractionDigits: 20 });
}

/** A number as a plain decimal string for an input field ("0.0000002"), never scientific notation. */
export function plainDecimal(n: number, significant = 3): string {
  if (!(n > 0)) return "";
  const digits = Math.max(0, significant - 1 - Math.floor(Math.log10(n)));
  return n.toFixed(Math.min(digits, 20)).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** Rounds a Q96 price down onto the auction's tick grid (floor + k·tickSpacing). */
export function toTick(q: bigint, floor: bigint, spacing: bigint): bigint {
  if (q <= floor) return floor;
  return floor + ((q - floor) / spacing) * spacing;
}

/** ETH amount (wei) → short string. */
export function fmtEth(wei: bigint, digits = 4): string {
  const s = formatUnits(wei, 18);
  const [i, f = ""] = s.split(".");
  const cut = f.slice(0, digits).replace(/0+$/, "");
  if (i === "0" && cut === "" && wei > 0n) return `<0.${"0".repeat(digits - 1)}1`;
  return cut ? `${Number(i).toLocaleString("en-US")}.${cut}` : Number(i).toLocaleString("en-US");
}

/** Token amount (18 decimals) → short string. */
export function fmtToken(units: bigint): string {
  const whole = units / SCALE;
  if (whole >= 1_000_000_000n) return `${(Number(whole / 10_000_000n) / 100).toLocaleString("en-US")}B`;
  if (whole >= 1_000_000n) return `${(Number(whole / 10_000n) / 100).toLocaleString("en-US")}M`;
  return fmtEth(units, 2);
}

/** Percentage with two decimals for bigint shares. */
export function pct(part: bigint, whole: bigint): string {
  if (whole <= 0n) return "0%";
  return `${(Number((part * 10_000n) / whole) / 100).toLocaleString("en-US")}%`;
}
