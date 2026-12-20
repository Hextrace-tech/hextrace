// Addresses the funding trail stops at, because the money's origin beyond them is not one wallet:
// exchange hot wallets, mixers and bridge contracts on Ethereum mainnet. This list is small on purpose and
// incomplete by nature; an address that is not on it is shown as unnamed, never guessed.
// Every address and name below was checked against its public Name Tag on etherscan.io on 2026-12-18; the names are
// Etherscan's own tags, so anyone can look them up.
export type LabelKind = "exchange" | "mixer" | "bridge";

export const LABELS: Record<string, { name: string; kind: LabelKind }> = {
  // Exchanges (hot wallets that send withdrawals)
  "0x28c6c06298d514db089934071355e5743bf21d60": { name: "Binance 14", kind: "exchange" },
  "0x21a31ee1afc51d94c2efccaa2092ad1028285549": { name: "Binance 15", kind: "exchange" },
  "0xdfd5293d8e347dfe59e90efd55b2956a1343963d": { name: "Binance 16", kind: "exchange" },
  "0xa9d1e08c7793af67e9d92fe308d5697fb81d3e43": { name: "Coinbase 10", kind: "exchange" },
  "0xda9dfa130df4de4673b89022ee50ff26f6ea73cf": { name: "Kraken 13", kind: "exchange" },
  "0x6cc5f688a315f3dc28a7781717a9a798a59fda7b": { name: "OKX", kind: "exchange" },
  "0xf89d7b9c864f589bbf53a82105107622b35eaa40": { name: "Bybit: Hot Wallet", kind: "exchange" },
  // Mixers (Tornado Cash ETH pools)
  "0x12d66f87a04a9e220743712ce6d9bb1b5616b8fc": { name: "Tornado.Cash: 0.1 ETH", kind: "mixer" },
  "0x47ce0c6ed5b0ce3d3a51fdb1c52dc66a7c3c2936": { name: "Tornado.Cash: 1 ETH", kind: "mixer" },
  "0x910cbd523d972eb0a6f4cae4618ad62622b39dbf": { name: "Tornado.Cash: 10 ETH", kind: "mixer" },
  "0xa160cdab225685da1d56aa342ad8841c3b53f291": { name: "Tornado.Cash: 100 ETH", kind: "mixer" },
  // Bridges (L1 contracts that pay out withdrawals from L2s)
  "0x49048044d57e1c92a77f79988d21fa8faf74e97e": { name: "Base: Base Portal", kind: "bridge" },
  "0xbeb5fc579115071764c7423a4f12edde41f106ed": { name: "Optimism: Portal", kind: "bridge" },
  "0x8315177ab297ba92a06054ce80a67ed4dbd7ed3a": { name: "Arbitrum: Bridge", kind: "bridge" },
};

export const labelOf = (address: string) => LABELS[address.toLowerCase()];
