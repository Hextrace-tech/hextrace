"use client";

import { useState } from "react";
import { BrandIcon, quoteBrand } from "./Brand";
import { TokenMark } from "./TokenMark";

/**
 * The token's real logo when one exists (from its contract, DexScreener or Trust Wallet), otherwise the generated
 * mark for its address. A small badge shows what the pool is paired with, like a chain badge on a wallet icon.
 */
export function TokenLogo({ logo, address, quote, size = 36 }: { logo?: string; address?: string | null; quote?: string | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  const q = quoteBrand(quote);
  return (
    <span className="tlogo" style={{ width: size, height: size }}>
      {logo && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : (
        <TokenMark address={address} size={size} />
      )}
      {q ? (
        <span className="tlogo-badge">
          <BrandIcon name={q} size={Math.round(size * 0.42)} />
        </span>
      ) : null}
    </span>
  );
}
