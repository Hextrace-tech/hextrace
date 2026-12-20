import type { ReactNode } from "react";
import "../launchpad.css";
import { Footer } from "@/components/Closing";
import { Nav } from "@/components/Nav";
import { WalletEnd } from "@/components/launchpad/WalletEnd";
import { Providers } from "@/components/launchpad/Providers";

// HEXTRACE Launch: instant launches and fair-launch sales on Uniswap's own contracts (Liquidity Launcher, CCA,
// LBPStrategy v4, InstantLaunchStrategy).
// Only these pages load the wallet libraries; the rest of the site stays read-only.
export default function LaunchpadLayout({ children }: { children: ReactNode }) {
  return (
    <Providers>
      <Nav solid wide end={<WalletEnd />} />
      <main className="page hx-page">
        <div className="wrap-wide">
          {children}
        </div>
      </main>
      <Footer />
    </Providers>
  );
}
