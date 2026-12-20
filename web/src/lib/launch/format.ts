// English (en-US) number formatting for the landing page. The app pages still use the Indonesian helpers in price.ts.
import { formatUnits } from "viem";
import { q96ToNumber } from "./price";

/** Q96 price → ETH per token in plain decimals ("0.0000052"), never scientific notation. */
export function enPrice(q: bigint): string {
  const n = q96ToNumber(q);
  if (n === 0) return "0";
  return n.toLocaleString("en-US", { maximumSignificantDigits: 4, maximumFractionDigits: 20 });
}

/** ETH amount (wei) → short string, rounded down. */
export function enEth(wei: bigint, digits = 2): string {
  const [i, f = ""] = formatUnits(wei, 18).split(".");
  const cut = f.slice(0, digits).replace(/0+$/, "");
  if (i === "0" && cut === "" && wei > 0n) return `<0.${"0".repeat(digits - 1)}1`;
  const whole = Number(i).toLocaleString("en-US");
  return cut ? `${whole}.${cut}` : whole;
}

export function enPercent(n: number, digits = 1): string {
  return `${n.toLocaleString("en-US", { maximumFractionDigits: digits })}%`;
}

/** Seconds → "2d 04:12:09". */
export function enClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const d = Math.floor(s / 86400);
  const hh = String(Math.floor((s % 86400) / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${d > 0 ? `${d}d ` : ""}${hh}:${mm}:${ss}`;
}
