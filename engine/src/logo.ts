import { type Address, type Hex, decodeFunctionResult, encodeFunctionData, getAddress, parseAbi } from "viem";
import { RpcError, RpcUnavailable, type RpcPool, hex } from "./rpc.ts";
import { type Fact, read, unknown } from "./types.ts";

// Where a launched token's real logo can come from, in order:
// 1. the token contract itself (launchpads such as Clanker store an image URL on-chain: imageUrl() / image()),
// 2. the token's DexScreener profile (set by the team, often some time after launch),
// 3. Trust Wallet's asset list (established tokens only).
// Fresh launches usually have none of these; the report then says unknown and the site draws a generated mark.

const ABI = parseAbi(["function imageUrl() view returns (string)", "function image() view returns (string)"]);

export type TokenLogo = { url: string; source: "contract" | "dexscreener" | "trustwallet" };

/** Accepts only https and ipfs image links (ipfs goes through a public gateway); anything else is ignored. */
export function cleanImageUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v || v.length > 500) return null;
  if (v.startsWith("ipfs://")) return `https://ipfs.io/ipfs/${v.slice(7).replace(/^ipfs\//, "")}`;
  if (/^https:\/\/[^\s"'<>]+$/i.test(v)) return v;
  return null;
}

async function fromContract(rpc: RpcPool, token: Address, block: bigint): Promise<string | null> {
  for (const fn of ["imageUrl", "image"] as const) {
    try {
      const { result } = await rpc.call<Hex>("eth_call", [{ to: token, data: encodeFunctionData({ abi: ABI, functionName: fn }) }, hex(block)]);
      const url = cleanImageUrl(decodeFunctionResult({ abi: ABI, functionName: fn, data: result }) as string);
      if (url) return url;
    } catch (e) {
      if (!(e instanceof RpcError) && !(e instanceof RpcUnavailable)) continue;
    }
  }
  return null;
}

async function fromDexScreener(token: Address, fetchImpl: typeof fetch): Promise<string | null> {
  const res = await fetchImpl(`https://api.dexscreener.com/tokens/v1/ethereum/${token}`, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) return null;
  const pairs = (await res.json()) as { baseToken?: { address?: string }; info?: { imageUrl?: string } }[];
  for (const p of Array.isArray(pairs) ? pairs : []) {
    if (p.baseToken?.address?.toLowerCase() !== token.toLowerCase()) continue;
    const url = cleanImageUrl(p.info?.imageUrl);
    if (url) return url;
  }
  return null;
}

async function fromTrustWallet(token: Address, fetchImpl: typeof fetch): Promise<string | null> {
  const url = `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/${getAddress(token)}/logo.png`;
  const res = await fetchImpl(url, { method: "HEAD", signal: AbortSignal.timeout(8_000) });
  return res.ok ? url : null;
}

export async function tokenLogo(rpc: RpcPool, token: Address, block: bigint, fetchImpl: typeof fetch = fetch): Promise<Fact<TokenLogo>> {
  const onchain = await fromContract(rpc, token, block);
  if (onchain) return read({ url: onchain, source: "contract" }, "token contract");
  try {
    const ds = await fromDexScreener(token, fetchImpl);
    if (ds) return read({ url: ds, source: "dexscreener" }, "dexscreener.com");
  } catch {
    /* fall through */
  }
  try {
    const tw = await fromTrustWallet(token, fetchImpl);
    if (tw) return read({ url: tw, source: "trustwallet" }, "trustwallet/assets");
  } catch {
    /* fall through */
  }
  return unknown("No logo on the token contract, DexScreener or Trust Wallet yet.");
}
