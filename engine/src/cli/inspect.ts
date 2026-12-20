// npm run inspect -- <launch tx hash> [--block N] [--eth 0.05]
// Prints the full report for the launch(es) created in that transaction.
import { parseEther, type Hex } from "viem";
import { launchesInTx } from "../detect.ts";
import { inspect, tally } from "../report.ts";
import { RpcPool } from "../rpc.ts";
import { toJson } from "../types.ts";

const args = process.argv.slice(2);
const tx = args.find((a) => /^0x[0-9a-fA-F]{64}$/.test(a)) as Hex | undefined;
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
if (!tx) {
  console.error("Usage: npm run inspect -- <launch tx hash> [--block N] [--eth 0.05]");
  process.exit(1);
}

const rpc = new RpcPool();
const launches = await launchesInTx(rpc, tx);
if (!launches.length) {
  console.error("No Uniswap pool or CCA auction was created in that transaction.");
  process.exit(1);
}
for (const l of launches) {
  const report = await inspect(rpc, l, {
    block: flag("--block") ? BigInt(flag("--block")!) : undefined,
    ethIn: flag("--eth") ? parseEther(flag("--eth")!) : undefined,
  });
  console.log(toJson(report));
  const t = tally(report);
  console.error(`\n${t.read} read · ${t.unknown} unknown · ${t.revert} reverted · pinned to block ${report.pin.number}`);
}
