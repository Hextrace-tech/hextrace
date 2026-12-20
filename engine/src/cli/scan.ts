// npm run scan -- [blocks]   Lists every launch found in the last N blocks (default 300, about an hour).
import { QUOTES } from "../addresses.ts";
import { detectLaunches } from "../detect.ts";
import { pinBlock } from "../report.ts";
import { RpcPool } from "../rpc.ts";

const blocks = BigInt(process.argv[2] ?? "300");
const rpc = new RpcPool();
const head = await pinBlock(rpc);
const launches = await detectLaunches(rpc, head.number - blocks + 1n, head.number);

console.log(`Blocks ${head.number - blocks + 1n} to ${head.number}: ${launches.length} launches\n`);
for (const l of launches) {
  const quote = l.quote ? QUOTES[l.quote.toLowerCase()] : "-";
  const extra =
    l.protocol === "uniswap-v4" && l.key
      ? `hooks ${l.key.hooks.slice(0, 10)}… fee ${l.key.fee}`
      : l.protocol === "uniswap-cca"
        ? `auction ${l.auction}`
        : `pool ${l.pool}`;
  console.log(`${l.block}  ${l.protocol.padEnd(11)}  ${(quote ?? "?").padEnd(4)}  token ${l.token ?? "?"}  ${extra}  tx ${l.txHash}`);
}
