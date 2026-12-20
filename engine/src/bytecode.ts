import { type Hex, hexToBytes, toFunctionSelector } from "viem";

// Opcodes worth naming in a report. Their presence is a fact; what the contract does with them is not claimed.
export const WATCH_OPCODES: Record<number, string> = {
  0xf0: "CREATE",
  0xf2: "CALLCODE",
  0xf4: "DELEGATECALL",
  0xf5: "CREATE2",
  0xff: "SELFDESTRUCT",
};

// Function signatures whose selectors are looked for in the bytecode. Finding one means the 4-byte value
// appears as PUSH4 data (normally the dispatch table); not finding one proves nothing.
export const WATCH_SIGNATURES = [
  "owner()",
  "transferOwnership(address)",
  "renounceOwnership()",
  "mint(address,uint256)",
  "mint(uint256)",
  "burn(address,uint256)",
  "pause()",
  "unpause()",
  "upgradeTo(address)",
  "upgradeToAndCall(address,bytes)",
  "blacklist(address)",
  "addToBlacklist(address)",
  "setBlacklist(address,bool)",
  "setFee(uint256)",
  "setFees(uint256,uint256)",
  "setTaxes(uint256,uint256)",
  "setBuyFee(uint256)",
  "setSellFee(uint256)",
  "setMaxTxAmount(uint256)",
  "setMaxWalletSize(uint256)",
  "excludeFromFee(address)",
  "setFeeReceiver(address)",
  "enableTrading()",
  "openTrading()",
  "setTradingEnabled(bool)",
] as const;

export const WATCH_SELECTORS: Record<string, string> = Object.fromEntries(
  WATCH_SIGNATURES.map((s) => [toFunctionSelector(s).toLowerCase(), s]),
);

/**
 * Solidity appends CBOR metadata to runtime code; its length sits in the last two bytes.
 * That tail is data, not code, so it is cut off before scanning.
 */
export function stripMetadata(code: Uint8Array): Uint8Array {
  if (code.length < 4) return code;
  const len = (code[code.length - 2] << 8) | code[code.length - 1];
  const start = code.length - 2 - len;
  if (len === 0 || start < 0) return code;
  const first = code[start];
  // A CBOR map with 1 to 5 entries starts with 0xa1..0xa5.
  if (first < 0xa1 || first > 0xa5) return code;
  return code.subarray(0, start);
}

export type Scan = {
  /** Watched opcodes found as instructions (never inside PUSH data). */
  opcodes: string[];
  /** Watched selectors found as PUSH4 values. */
  selectors: string[];
  size: number;
};

/** Walks the code instruction by instruction, skipping the data bytes of PUSH1..PUSH32. */
export function scanBytecode(codeHex: Hex): Scan {
  const raw = hexToBytes(codeHex);
  const code = stripMetadata(raw);
  const ops = new Set<string>();
  const sels = new Set<string>();
  for (let i = 0; i < code.length; i++) {
    const op = code[i];
    if (op >= 0x60 && op <= 0x7f) {
      const n = op - 0x5f;
      if (n === 4 && i + 4 < code.length) {
        const sel = "0x" + Array.from(code.subarray(i + 1, i + 5), (b) => b.toString(16).padStart(2, "0")).join("");
        if (WATCH_SELECTORS[sel]) sels.add(WATCH_SELECTORS[sel]);
      }
      i += n;
      continue;
    }
    if (WATCH_OPCODES[op]) ops.add(WATCH_OPCODES[op]);
  }
  return { opcodes: [...ops].sort(), selectors: [...sels].sort(), size: raw.length };
}

const MINIMAL_PROXY = /^0x363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3$/i;

/** EIP-1167 minimal proxy: the whole runtime code forwards every call to one fixed address. */
export function minimalProxyTarget(codeHex: Hex): Hex | null {
  const m = MINIMAL_PROXY.exec(codeHex);
  return m ? (`0x${m[1]}` as Hex) : null;
}

/** EIP-7702: an account whose code is 0xef0100 + address delegates its execution to that address. */
export function delegationTarget(codeHex: Hex): Hex | null {
  const c = codeHex.toLowerCase();
  return c.startsWith("0xef0100") && c.length === 2 + 46 ? (`0x${c.slice(8)}` as Hex) : null;
}
