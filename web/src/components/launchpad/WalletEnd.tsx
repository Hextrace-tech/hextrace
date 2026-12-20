"use client";

import { Connect } from "./Connect";
import { NETWORK } from "@/lib/launch/net";

/** The right end of the site bar on the launch pages: the network (when it is the local fork) and the wallet. */
export function WalletEnd() {
  return (
    <span className="hx-navend">
      {NETWORK === "local" ? (
        <span className="lt-chip mono hx-forkchip" title="A copy of Ethereum running on this computer. Nothing here is real money.">
          Local fork
        </span>
      ) : null}
      <Connect />
    </span>
  );
}
