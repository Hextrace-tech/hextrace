import type { Address, Hex } from "viem";
import { auctionAbi, ccaFactoryAbi } from "@/lib/launch/abi";
import { decodeAuctionParams } from "@/lib/launch/checker";
import { getLogsChunked } from "@/lib/launch/logs";
import { liveState, readPool } from "@/lib/launch/reads";
import { client, deployment, isAddr, json } from "../client";

// GET /api/bot/sale?a=<auction>&from=<block it was created>  The phase of one CCA sale, for the bot's sale alerts.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const a = q.get("a");
  const from = q.get("from");
  if (!isAddr(a)) return json({ error: "a must be an auction address" }, 400);
  if (!deployment) return json({ error: "HEXTRACE Launch is not deployed on this network" }, 503);
  try {
    const auction = a as Address;
    const read = (functionName: "startBlock" | "endBlock" | "claimBlock") => client.readContract({ address: auction, abi: auctionAbi, functionName });
    const [head, startBlock, endBlock, claimBlock, state] = await Promise.all([
      client.getBlockNumber(),
      read("startBlock"),
      read("endBlock"),
      read("claimBlock"),
      liveState(client, deployment, auction),
    ]);
    // The target is in the creation log, at the one block the sale was created in.
    let target: bigint | null = null;
    if (from && /^\d+$/.test(from)) {
      const logs = await getLogsChunked(client, { address: deployment.ccaFactory, event: ccaFactoryAbi[0], args: { auction }, fromBlock: BigInt(from), toBlock: BigInt(from) });
      if (logs[0]) target = decodeAuctionParams((logs[0].args as { configData: Hex }).configData).requiredCurrencyRaised;
    }
    // Only sales that go through HEXTRACE Launch's LBPStrategy have a pool step this can read.
    const pool = head >= endBlock && state.isGraduated ? await readPool(client, deployment, auction, endBlock).catch(() => undefined) : undefined;
    return json({ head, startBlock, endBlock, claimBlock, raised: state.currencyRaised, target, graduated: state.isGraduated, migrated: !!pool?.migrated });
  } catch (e) {
    return json({ error: (e as Error).message.slice(0, 200) }, 502);
  }
}
