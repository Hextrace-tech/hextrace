// Test wallets for the local fork. They are fresh addresses that scripts/fork-setup.ts funds and unlocks on anvil.
// anvil's own well-known accounts are not used: on Ethereum mainnet someone has put "sweeper" code (EIP-7702) on
// them, so on a fork every wei sent to them is forwarded away.
import { keccak256, toHex, type Address } from "viem";

export const LOCAL_TEST_ACCOUNTS: readonly Address[] = ["creator", "bidder 1", "bidder 2", "bidder 3"].map(
  (n) => `0x${keccak256(toHex(`hextrace launch fork ${n}`)).slice(26)}` as Address,
);
