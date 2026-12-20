import { engine, type LaunchDetail, type LaunchRow } from "@/lib/engine";
import { proofOf } from "@/lib/proof";
import { proofImage } from "@/lib/proofImage";

/** "latest" (used on the landing page) means the newest launch whose test trade has run. */
async function resolve(id: string) {
  if (id !== "latest") return id;
  const list = await engine<{ launches: LaunchRow[] }>("launches?limit=60");
  return list?.launches.find((l) => l.reportBlock && l.summary?.sell.state === "read")?.id ?? null;
}

// GET /launch/<id>/card.png: the proof card as an image (link previews use it). ?download=1 saves it as a file.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = await resolve((await params).id);
  const d = id ? await engine<LaunchDetail>(`launch/${id}`) : null;
  const p = d ? proofOf(d) : null;
  if (!p) return new Response("No report for this launch yet.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const name = `hextrace-${p.symbol.replace(/[^A-Za-z0-9]/g, "").slice(0, 16) || "launch"}-block-${p.pin.block}.png`;
  const download = new URL(req.url).searchParams.has("download");
  return proofImage(p, {
    // A report changes only when the engine reads the launch again; a minute of caching is plenty.
    "cache-control": "public, max-age=60",
    ...(download ? { "content-disposition": `attachment; filename="${name}"` } : {}),
  });
}
