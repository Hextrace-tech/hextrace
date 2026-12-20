import { myLaunches } from "@/lib/launch/reads";
import { client, deployment, isAddr, json } from "../client";

// GET /api/bot/mine?owner=0x…  Every HEXTRACE Launch token that wallet created, with its phase and claimable fees.
export async function GET(req: Request) {
  const owner = new URL(req.url).searchParams.get("owner");
  if (!isAddr(owner)) return json({ error: "owner must be an address" }, 400);
  if (!deployment) return json({ error: "HEXTRACE Launch is not deployed on this network" }, 503);
  try {
    const head = await client.getBlockNumber();
    const launches = await myLaunches(client, deployment, owner, head);
    return json({ head, launches });
  } catch (e) {
    return json({ error: (e as Error).message.slice(0, 200) }, 502);
  }
}
