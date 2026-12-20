// Real brand marks, stored in /public/logos. PNGs are full-colour official logos (Trust Wallet assets);
// SVGs are single-colour marks (Simple Icons), drawn through a CSS mask so they take the brand colour.

type Png = { kind: "png"; src: string };
type Svg = { kind: "svg"; src: string; color: string };

export const BRANDS = {
  ethereum: { kind: "png", src: "/logos/ethereum.png" },
  uniswap: { kind: "png", src: "/logos/uniswap.png" },
  etherscan: { kind: "png", src: "/logos/etherscan.png" },
  weth: { kind: "png", src: "/logos/weth.png" },
  usdc: { kind: "png", src: "/logos/usdc.png" },
  usdt: { kind: "png", src: "/logos/usdt.png" },
  dai: { kind: "png", src: "/logos/dai.png" },
  arbitrum: { kind: "png", src: "/logos/arbitrum.png" },
  base: { kind: "png", src: "/logos/base.png" },
  optimism: { kind: "png", src: "/logos/optimism.png" },
  alchemy: { kind: "svg", src: "/logos/alchemy.svg", color: "#f3eee3" },
  telegram: { kind: "svg", src: "/logos/telegram.svg", color: "#26A5E4" },
  binance: { kind: "svg", src: "/logos/binance.svg", color: "#F0B90B" },
  coinbase: { kind: "svg", src: "/logos/coinbase.svg", color: "#0052FF" },
} satisfies Record<string, Png | Svg>;

export type BrandName = keyof typeof BRANDS;

export function BrandIcon({ name, size = 20, className = "" }: { name: BrandName; size?: number; className?: string }) {
  const b: Png | Svg = BRANDS[name];
  if (b.kind === "png")
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={b.src} alt="" width={size} height={size} className={`brand-icon ${className}`} loading="lazy" decoding="async" />;
  return (
    <span
      aria-hidden
      className={`brand-icon brand-mask ${className}`}
      style={{ width: size, height: size, backgroundColor: b.color, maskImage: `url(${b.src})`, WebkitMaskImage: `url(${b.src})` }}
    />
  );
}

/** Logo for a pool's quote asset, by address. */
export function quoteBrand(quote?: string | null): BrandName | null {
  switch (quote?.toLowerCase()) {
    case "0x0000000000000000000000000000000000000000":
      return "ethereum";
    case "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2":
      return "weth";
    case "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48":
      return "usdc";
    case "0xdac17f958d2ee523a2206206994597c13d831ec7":
      return "usdt";
    case "0x6b175474e89094c44da98b954eedeac495271d0f":
      return "dai";
    default:
      return null;
  }
}

export const BOT_USERNAME = "HextraceWatchBot";
/** Where to reach HEXTRACE: the public code and the contact address (footer, docs). */
export const GITHUB_URL = "https://github.com/Hextrace-tech/hextrace";
export const CONTACT_EMAIL = "dev@hextrace.tech";
