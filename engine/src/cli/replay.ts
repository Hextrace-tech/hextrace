// npm run replay -- [blocks] [count]
// Phase 1 exit test: finds real launches in the last N blocks (default 2400, about 8 hours), builds a full report
// for up to `count` of them (default 10), and compares the simulated sell with the swaps that really happened.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { QUOTES } from "../addresses.ts";
import { detectLaunches, isEthQuoted } from "../detect.ts";
import { countSwaps } from "../market.ts";
import { inspect, pinBlock, tally } from "../report.ts";
import { RpcPool } from "../rpc.ts";
import { routeFor } from "../router.ts";
import type { RoundTrip, RoundTripRevert } from "../simulate.ts";
import { type Launch, toJson } from "../types.ts";

const blocks = BigInt(process.argv[2] ?? "2400");
const want = Number(process.argv[3] ?? "10");
const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "..", "replay");
mkdirSync(join(outDir, "reports"), { recursive: true });

const rpc = new RpcPool();
const head = await pinBlock(rpc);
console.error(`Scanning blocks ${head.number - blocks + 1n}..${head.number}`);
const all = await detectLaunches(rpc, head.number - blocks + 1n, head.number);
const candidates = all.filter((l) => l.token && isEthQuoted(l) && routeFor(l).ok);
console.error(`${all.length} launches, ${candidates.length} ETH-quoted and simulatable`);

// Keep launches that real users traded, and mix protocols: hooked v4, plain v4, v2, v3.
const bucket = (l: Launch) => (l.protocol === "uniswap-v4" ? (BigInt(l.key!.hooks) === 0n ? "v4" : "v4-hook") : l.protocol.replace("uniswap-", ""));
const traded: { l: Launch; buys: number; sells: number }[] = [];
// Launches people bought but nobody sold: the case where a sell may be blocked. Replayed on top of the main set.
const noSells: typeof traded = [];
// Newest first, at most 60: counting swaps is the slowest part on free RPCs.
for (const l of candidates.reverse().slice(0, 60)) {
  const s = await countSwaps(rpc, l, head.number);
  if (s.state !== "read" || !s.value) continue;
  if (s.value.buys >= 2) traded.push({ l, buys: s.value.buys, sells: s.value.sells });
  if (s.value.buys >= 3 && s.value.sells === 0) noSells.push({ l, buys: s.value.buys, sells: 0 });
}
const picked: typeof traded = [];
const order = ["v4-hook", "v4", "v2", "v3"];
const withSells = traded.filter((t) => t.sells > 0);
for (let round = 0; picked.length < want && round < want; round++) {
  for (const b of order) {
    const next = withSells.find((t) => bucket(t.l) === b && !picked.includes(t));
    if (next && picked.length < want) picked.push(next);
  }
}
const extra = noSells.slice(0, 5);
console.error(`${traded.length} launches had real buys (${noSells.length} with buys but no sells); replaying ${picked.length} + ${extra.length}\n`);
picked.push(...extra);

const liquidityNote = (r: { facts: Record<string, { state: string; value?: unknown }> }) => {
  const p = r.facts["pool.state"];
  if (p?.state !== "read") return "";
  return (p.value as { activeLiquidity: bigint }).activeLiquidity === 0n ? " (pool has no active liquidity at this block)" : "";
};

type Row = { token: string; kind: string; block: bigint; sim: string; loss: string; real: string; verdict: string; tally: string };
const rows: Row[] = [];
for (const { l } of picked) {
  const report = await inspect(rpc, l);
  let swaps = await countSwaps(rpc, l, report.pin.number);
  if (swaps.state !== "read") swaps = await countSwaps(rpc, l, report.pin.number);
  const sim = report.facts["sell.n+0"];
  const later = report.facts["sell.n+20"];
  const real = swaps.state === "read" ? swaps.value! : null;
  const simOk = sim.state === "read";
  const simRevert = sim.state === "revert";
  let verdict: string;
  if (sim.state === "unknown" || !real) verdict = "unknown";
  else if (simOk && real.sells > 0) verdict = "match: both sell";
  else if (simRevert && real.sells === 0) verdict = "match: no sells either way";
  else if (simOk && real.sells === 0) verdict = "not comparable: sell works, nobody sold yet";
  else verdict = "MISMATCH: simulated sell reverted, real sells exist";
  const loss = (f: typeof sim) =>
    f.state === "read" ? `${((f.value as RoundTrip).lossBps / 100).toFixed(2)}%` : f.state === "revert" ? `revert (${(f.value as RoundTripRevert).step})` : "unknown";
  const t = tally(report);
  rows.push({
    token: `${String(report.facts["token.symbol"]?.value ?? "?")} ${l.token}`,
    kind: bucket(l),
    block: l.block,
    sim: simOk
      ? "sell works"
      : simRevert
        ? `reverted at ${(sim.value as RoundTripRevert).step}: ${(sim.value as RoundTripRevert).reason}${liquidityNote(report)}`
        : `unknown: ${sim.note}`,
    loss: `${loss(sim)} → ${loss(later)}`,
    real: real ? `${real.buys} buys / ${real.sells} sells` : "unknown",
    verdict,
    tally: `${t.read}/${t.unknown}/${t.revert}`,
  });
  writeFileSync(join(outDir, "reports", `${l.block}-${l.token}.json`), toJson(report));
  console.error(`${verdict.padEnd(34)} ${bucket(l).padEnd(8)} ${rows.at(-1)!.token}  ${rows.at(-1)!.loss}  real ${rows.at(-1)!.real}`);
}

const count = (p: string) => rows.filter((r) => r.verdict.startsWith(p)).length;
const md = [
  `# Replay of ${rows.length} real Ethereum launches`,
  "",
  `Pinned at block ${head.number} (${new Date(Number(head.timestamp) * 1000).toISOString()}). Launches from the previous ${blocks} blocks that real users traded.`,
  `Each report simulates buy → approve → sell (0.05 ETH) at the pinned block and 20 blocks later, then compares with the swaps that actually happened in the pool.`,
  `The last rows (if any) are extra launches that had buys but no sells at all, to test reverted sells as well.`,
  "",
  `**Result:** ${count("match")} match · ${count("MISMATCH")} mismatch · ${count("not comparable")} not comparable · ${count("unknown")} unknown`,
  "",
  "| Token | Kind | Launch block | Simulated sell | Round-trip loss (N → N+20) | Real swaps since launch | Comparison | Facts read/unknown/revert |",
  "|---|---|---|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.token} | ${r.kind} | ${r.block} | ${r.sim} | ${r.loss} | ${r.real} | ${r.verdict} | ${r.tally} |`),
  "",
  `Quote assets seen: ${[...new Set(picked.map((p) => QUOTES[p.l.quote!.toLowerCase()]))].join(", ")}. Full reports: \`replay/reports/\`.`,
  "",
].join("\n");
writeFileSync(join(outDir, "SUMMARY.md"), md);
console.log(md);
