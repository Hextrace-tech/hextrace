import { type Address, getAddress } from "viem";
import { labelOf } from "./labels.ts";
import { type Fact, read, unknown } from "./types.ts";

// Etherscan API V2, chain 1. The free plan allows about 3 calls per second; every call here waits its turn.
const BASE = "https://api.etherscan.io/v2/api";
const GAP_MS = 400;

type EtherscanTx = { hash: string; blockNumber: string; from: string; to: string; value: string; isError?: string; contractAddress?: string };

export type FundingHop = {
  /** The wallet whose first funding is looked up. */
  address: Address;
  /** Who sent it its first ETH, or null when no incoming ETH was found. */
  fundedBy: Address | null;
  value?: string;
  block?: number;
  tx?: string;
  /** Name of the funder when it is a known exchange, mixer or bridge. */
  label?: string;
  kind?: string;
};

export type FundingTrail = {
  creator: Address;
  creationTx?: string;
  hops: FundingHop[];
  /** Name of the exchange, mixer or bridge the trail stopped at, or null when it stopped for another reason. */
  stoppedAt: string | null;
  reason: "named" | "max-hops" | "no-funding" | "contract";
};

export class Etherscan {
  private last = 0;
  private key: string;
  private fetchImpl: typeof fetch;
  constructor(key: string, fetchImpl: typeof fetch = fetch) {
    this.key = key;
    this.fetchImpl = fetchImpl;
  }

  private async get<T>(params: Record<string, string>): Promise<T> {
    const wait = this.last + GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.last = Date.now();
    const qs = new URLSearchParams({ chainid: "1", ...params, apikey: this.key });
    const res = await this.fetchImpl(`${BASE}?${qs}`);
    const body = (await res.json()) as { status: string; message: string; result: T | string };
    if (body.status !== "1") {
      // "No transactions found" is an answer, not an error.
      if (/no (transactions|records) found/i.test(body.message) || (Array.isArray(body.result) && body.result.length === 0)) return [] as T;
      throw new Error(typeof body.result === "string" ? body.result : body.message);
    }
    return body.result as T;
  }

  /** Contract creator and creation tx (free endpoint). */
  async creator(contract: Address): Promise<{ creator: Address; tx: string } | null> {
    const r = await this.get<{ contractCreator: string; txHash: string }[]>({ module: "contract", action: "getcontractcreation", contractaddresses: contract });
    return r[0] ? { creator: getAddress(r[0].contractCreator), tx: r[0].txHash } : null;
  }

  /** First ETH that reached `who`: the earliest of its first plain transfer in and its first internal transfer in. */
  async firstFunding(who: Address): Promise<{ from: Address; value: string; block: number; tx: string } | null> {
    const pick = (list: EtherscanTx[]) =>
      list.find((t) => t.to?.toLowerCase() === who.toLowerCase() && BigInt(t.value || "0") > 0n && t.isError !== "1");
    const normal = pick(await this.get<EtherscanTx[]>({ module: "account", action: "txlist", address: who, startblock: "0", endblock: "99999999", page: "1", offset: "25", sort: "asc" }));
    const internal = pick(
      await this.get<EtherscanTx[]>({ module: "account", action: "txlistinternal", address: who, startblock: "0", endblock: "99999999", page: "1", offset: "25", sort: "asc" }),
    );
    const first = [normal, internal].filter((t): t is EtherscanTx => !!t).sort((a, b) => Number(a.blockNumber) - Number(b.blockNumber))[0];
    return first ? { from: getAddress(first.from), value: first.value, block: Number(first.blockNumber), tx: first.hash } : null;
  }
}

/**
 * Follows where the token creator's first ETH came from, up to `maxHops` wallets back. It stops at a known
 * exchange, mixer or bridge, because past that point the money is not one person's. Unknown wallets stay unnamed.
 */
export async function fundingTrail(es: Etherscan | null, token: Address, maxHops = 3): Promise<Fact<FundingTrail>> {
  if (!es) return unknown("Funding trail needs an Etherscan API key (ETHERSCAN_API_KEY in .env).");
  try {
    const c = await es.creator(token);
    if (!c) return unknown("Etherscan has no creation record for this token.", "etherscan.io");
    const hops: FundingHop[] = [];
    let who = c.creator;
    let stoppedAt: string | null = null;
    let reason: FundingTrail["reason"] = "max-hops";
    for (let i = 0; i < maxHops; i++) {
      const f = await es.firstFunding(who);
      if (!f) {
        hops.push({ address: who, fundedBy: null });
        reason = "no-funding";
        break;
      }
      const label = labelOf(f.from);
      hops.push({ address: who, fundedBy: f.from, value: f.value, block: f.block, tx: f.tx, ...(label ? { label: label.name, kind: label.kind } : {}) });
      if (label) {
        stoppedAt = label.name;
        reason = "named";
        break;
      }
      who = f.from;
    }
    return read({ creator: c.creator, creationTx: c.tx, hops, stoppedAt, reason }, "etherscan.io");
  } catch (e) {
    return unknown(`Etherscan could not be read: ${(e as Error).message}`, "etherscan.io");
  }
}
