// The block each network's HEXTRACE Launch contracts (vault + FeeSplitter) were deployed in, or null before that.
// The launch list scans from this block. Set "mainnet" after the one-time setup on Ethereum (L4).
// "local" is any recent block: the fork starts from today's mainnet, where the contracts are deployed by the e2e
// script or the setup page.
export const DEPLOY_BLOCK: Record<"local" | "mainnet", number | null> = {
  local: 26_657_311, // first block after the fork point, so log scans never reach the remote RPC
  mainnet: 26_658_692, // vault 26,658,692 · FeeSplitter 26,658,693 · InstantLaunchStrategy 26,658,694 (2026-12-19, deployer 0x2d66…b998)
};
