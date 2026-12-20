import { launchesLive, myBids } from "@/lib/launch/reads";
import { client, deployment, isAddr, json } from "../client";

// GET /api/bot/bids?owner=0x…  That wallet's bids in HEXTRACE Launch sales, with what each one can do now.
export async function GET(req: Request) {
  const owner = new URL(req.url).searchParams.get("owner");
  if (!isAddr(owner)) return json({ error: "owner must be an address" }, 400);
  if (!deployment) return json({ error: "HEXTRACE Launch is not deployed on this network" }, 503);
  try {
    const [head, { launches }] = await Promise.all([client.getBlockNumber(), launchesLive(client, deployment)]);
    const out = [];
    for (const l of launches) {
      const bids = await myBids(client, l.auction, owner, l.createdBlock);
      for (const b of bids)
        out.push({
          auction: l.auction,
          symbol: l.symbol,
          id: b.id,
          amount: b.amount,
          maxPrice: b.maxPrice,
          // The sale's phase decides what the bid can do: still in, refund (target missed), or claim.
          phase: head < l.endBlock ? "live" : l.state.isGraduated ? "graduated" : "missed",
          exited: b.exitedBlock > 0n,
          claimed: b.claimed,
          tokens: b.exit?.tokens ?? b.tokensFilled,
          refund: b.exit?.refund ?? null,
        });
    }
    return json({ head, bids: out });
  } catch (e) {
    return json({ error: (e as Error).message.slice(0, 200) }, 502);
  }
}
