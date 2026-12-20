import { type Address, type Hex, getAddress } from "viem";
import { RpcUnavailable, type RpcPool, hex } from "./rpc.ts";
import { type Fact, read, unknown } from "./types.ts";

// EIP-1967 slots (keccak256("eip1967.proxy.<name>") - 1) and the older EIP-1822 PROXIABLE slot.
export const SLOTS = {
  implementation: "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc",
  admin: "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103",
  beacon: "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50",
  proxiable: "0xc5f16f0fcc639fa48a6947836d9850f504798523bf8c9a3a87d5876cf622bcf7",
} as const;

export type ProxySlots = Partial<Record<keyof typeof SLOTS, Address>>;

const slotAddress = (word: Hex): Address | null => {
  const n = BigInt(word);
  if (n === 0n) return null;
  return getAddress(`0x${word.slice(-40)}`);
};

/**
 * Reads the standard proxy slots. A set slot is proof of a proxy; empty slots are reported as unknown,
 * because a contract can still forward calls in a non-standard way.
 */
export async function readProxySlots(rpc: RpcPool, target: Address, block: bigint): Promise<Fact<ProxySlots>> {
  try {
    const found: ProxySlots = {};
    let source = "";
    for (const [name, slot] of Object.entries(SLOTS) as [keyof typeof SLOTS, Hex][]) {
      const { result, source: s } = await rpc.call<Hex>("eth_getStorageAt", [target, slot, hex(block)]);
      source = s;
      const a = slotAddress(result);
      if (a) found[name] = a;
    }
    if (Object.keys(found).length) return read(found, source);
    return unknown("No standard proxy slot is set. A custom proxy pattern cannot be ruled out.", source);
  } catch (e) {
    if (e instanceof RpcUnavailable) return unknown("Storage could not be read from any RPC.");
    return unknown(`Storage read failed: ${(e as Error).message}`);
  }
}
