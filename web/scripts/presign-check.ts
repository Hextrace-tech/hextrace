// Runs the pre-sign check (src/lib/launch/presign.ts) from node against Ethereum mainnet through the public RPC, for an
// instant launch and two sales. Nothing is signed or sent: eth_simulateV1 runs everything on a copy of the state.
//   node --experimental-strip-types --no-warnings scripts/presign-check.ts
import { createPublicClient, encodeAbiParameters, http, keccak256, type Address, type PublicClient } from "viem";
import { mainnet } from "viem/chains";
import { uerc20FactoryAbi } from "../src/lib/launch/abi.ts";
import { NETWORKS, UNISWAP } from "../src/lib/launch/config.ts";
import { instantCalldata, launchCalldata, plan, type LaunchForm } from "../src/lib/launch/plan.ts";
import { preSign } from "../src/lib/launch/presign.ts";

const c = createPublicClient({ chain: mainnet, transport: http(NETWORKS.mainnet.rpc) }) as PublicClient;
// Any address works as the creator; this one is the HEXTRACE deployer, so the gas check reads a real balance.
const creator: Address = "0x2d66a74b2d1eb69d5A2cEAB92B6Adea2A6C9b998";
const run = Date.now().toString(36).slice(-4).toUpperCase();

const form = (over: Partial<LaunchForm>): LaunchForm => ({
  name: `Presign Test ${run}`,
  symbol: `PST${run}`.slice(0, 11),
  description: "",
  website: "",
  image: "",
  x: "",
  supply: "1000000000",
  floorPrice: "0.000000001",
  minRaise: "0.5",
  durationMin: "30",
  startInMin: "10",
  ...over,
});

async function tokenFor(f: LaunchForm) {
  const graffiti = keccak256(encodeAbiParameters([{ type: "address" }], [creator]));
  return c.readContract({
    address: UNISWAP.uerc20Factory,
    abi: uerc20FactoryAbi,
    functionName: "getUERC20Address",
    args: [f.name, f.symbol, 18, UNISWAP.launcher, graffiti],
  });
}

let failed = 0;
function show(title: string, r: Awaited<ReturnType<typeof preSign>>, expect: Record<string, string>) {
  console.log(`\n== ${title} (from block ${r.block}${r.withSetup ? ", HEXTRACE contracts set up inside the simulation" : ""})`);
  for (const i of r.items) {
    const want = expect[i.id];
    const bad = want && want !== i.state;
    if (bad) failed++;
    console.log(`${bad ? "!!" : "  "} [${i.state}] ${i.label}: ${i.detail}`);
  }
}

const head = await c.getBlockNumber();

const fi = form({});
const ti = await tokenFor(fi);
show("Instant launch", await preSign(c, { mode: "instant", creator, token: ti, symbol: fi.symbol, data: instantCalldata(fi, creator, ti) }), {
  launch: "ok",
  supply: "ok",
  lp: "ok",
  pool: "ok",
  trade: "ok",
  others: "ok",
});

for (const [title, over, expect] of [
  [
    "Sale, opens in 10 min, runs 30 min",
    { startInMin: "10", durationMin: "30" },
    { launch: "ok", supply: "ok", sale: "ok", pool: "ok", bid: "ok", refund: "ok" },
  ],
  [
    "Sale, opens in 1 hour",
    { startInMin: "60", durationMin: "60", name: `Presign Late ${run}` },
    { launch: "ok", supply: "ok", sale: "ok", pool: "ok", bid: "unknown" },
  ],
] as const) {
  const f = form(over);
  const p = plan(f, head, 1 / 12);
  if (!p.ok) throw new Error(JSON.stringify(p.errors));
  const t = await tokenFor(f);
  show(
    title,
    await preSign(c, { mode: "sale", creator, token: t, symbol: f.symbol, data: launchCalldata(f, p.plan, creator, t), plan: p.plan }),
    expect,
  );
}

console.log(failed ? `\n${failed} check(s) did not match.` : "\nAll checks matched.");
process.exit(failed ? 1 : 0);
