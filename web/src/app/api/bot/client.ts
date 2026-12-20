// Server-side chain reads for the Telegram bot (engine/src/telegram.ts), with the same code the pages use, so the
// bot and the web never disagree. Read-only: public chain data, no keys, no user data stored.
import { createPublicClient, http, type PublicClient } from "viem";
import { DEPLOY, RPC, chain } from "@/lib/launch/net";

export const client = createPublicClient({ chain, transport: http(RPC, { retryCount: 2 }) }) as PublicClient;
export const deployment = DEPLOY;
export const isAddr = (a: string | null): a is `0x${string}` => !!a && /^0x[0-9a-fA-F]{40}$/.test(a);

/** JSON with bigint as decimal strings. */
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v)), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
