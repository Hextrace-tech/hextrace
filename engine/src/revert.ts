import { type Hex, decodeErrorResult, parseAbi } from "viem";

// Errors a Universal Router round trip commonly ends with. Anything else is reported by its 4-byte selector.
const KNOWN = parseAbi([
  "error Error(string)",
  "error Panic(uint256)",
  "error ExecutionFailed(uint256 commandIndex, bytes message)",
  "error WrappedError(address target, bytes4 selector, bytes reason, bytes details)",
  "error V4TooLittleReceived(uint256 minAmountOutReceived, uint256 amountReceived)",
  "error V2TooLittleReceived()",
  "error V3TooLittleReceived()",
  "error TransferFailed()",
  "error InsufficientETH()",
  "error InsufficientToken()",
  "error DeltaNotNegative(address currency)",
  "error HookAddressNotValid(address hooks)",
  "error HookCallFailed()",
]);

/** Turns revert data into a short readable reason, unwrapping the router's nested errors. */
export function describeRevert(data: Hex | undefined, depth = 0): string {
  if (!data || data === "0x") return "reverted without a reason";
  if (depth > 4) return `revert ${data.slice(0, 10)}`;
  try {
    const d = decodeErrorResult({ abi: KNOWN, data });
    switch (d.errorName) {
      case "Error":
        return `"${d.args[0]}"`;
      case "Panic":
        return `panic 0x${(d.args[0] as bigint).toString(16)}`;
      case "ExecutionFailed":
        return describeRevert(d.args[1] as Hex, depth + 1);
      case "WrappedError":
        return `${describeRevert(d.args[2] as Hex, depth + 1)} (in ${(d.args[0] as string).slice(0, 10)}…)`;
      default:
        return d.errorName;
    }
  } catch {
    return `custom error ${data.slice(0, 10)}`;
  }
}
