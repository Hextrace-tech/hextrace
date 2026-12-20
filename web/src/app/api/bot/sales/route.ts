import { launchesLive } from "@/lib/launch/reads";
import { client, deployment, json } from "../client";

// GET /api/bot/sales  Every HEXTRACE Launch fair-launch sale with its live numbers (newest first), for the bot.
export async function GET() {
  if (!deployment) return json({ error: "HEXTRACE Launch is not deployed on this network" }, 503);
  try {
    const [head, { launches }] = await Promise.all([client.getBlockNumber(), launchesLive(client, deployment)]);
    const sales = launches
      .map((l) => ({
        auction: l.auction,
        token: l.token,
        name: l.name,
        symbol: l.symbol,
        startBlock: l.startBlock,
        endBlock: l.endBlock,
        createdBlock: l.createdBlock,
        target: l.required,
        floorPrice: l.floorPrice,
        clearingPrice: l.state.clearingPrice,
        raised: l.state.currencyRaised,
        graduated: l.state.isGraduated,
        migrated: l.migrated,
      }))
      .sort((a, b) => Number(b.createdBlock - a.createdBlock));
    return json({ head, sales });
  } catch (e) {
    return json({ error: (e as Error).message.slice(0, 200) }, 502);
  }
}
