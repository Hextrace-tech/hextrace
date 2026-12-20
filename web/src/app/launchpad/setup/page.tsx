"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { StateDot } from "@/components/Facts";
import { Notice, TxButton, useClient } from "@/components/launchpad/ui";
import { deployOwn } from "@/lib/launch/actions";
import { CREATE2_DEPLOYER, OWN } from "@/lib/launch/config";
import { DEPLOY, NETWORK, chain, explorerAddress, short } from "@/lib/launch/net";

const STEPS = [
  { key: "vault", title: "Creator vault", gas: "1.47 M gas", what: "Holds the swap fees of every launch until the token's creator claims them. Only each token's creator can claim its share." },
  { key: "feeSplitter", title: "FeeSplitter", gas: "1.72 M gas", what: "Receives the LP position of every launch and never lets it go. Sends 100% of the swap fees to the vault." },
  { key: "instant", title: "InstantLaunchStrategy", gas: "≈2.9 M gas", what: "Opens an instant launch: the whole supply as LP in an ETH/token pool, LP to the FeeSplitter, creator registered in the vault." },
] as const;

/**
 * One-time setup of HEXTRACE Launch on a network: three transactions from the owner's own wallet, each sending
 * Uniswap's unchanged code to the public CREATE2 deployer. The contracts have no owner, so who deploys them does not matter.
 */
export default function SetupPage() {
  const c = useClient();
  const { address, isConnected, chainId } = useConnection();
  const q = useQuery({
    queryKey: ["setup", chain.id],
    queryFn: async () => {
      const out: Record<string, boolean> = {};
      for (const s of STEPS) {
        const code = await c.getCode({ address: OWN[s.key].address });
        out[s.key] = !!code && code !== "0x";
      }
      return out;
    },
    refetchInterval: 8_000,
  });
  const done = q.data && STEPS.every((s) => q.data[s.key]);
  const onChain = isConnected && chainId === chain.id;

  return (
    <>
      <nav className="lp-crumbs mono" aria-label="Breadcrumb">
        <Link href="/launchpad">Launch</Link>
        <span aria-hidden>/</span>
        <span className="c-faint">Setup · {chain.name}</span>
      </nav>
      <section className="page-head hx-launch-head">
        <h1 className="page-title">
          Three contracts, <em>deployed once.</em>
        </h1>
        <p className="sec-lede">
          All three are Uniswap&apos;s own code (liquidity-launcher v3.3.0), sent unchanged through the public CREATE2 deployer {short(CREATE2_DEPLOYER)}.
          Their addresses are fixed in advance and the same on the local fork and on Ethereum. They have no owner and no admin key. Your wallet signs;
          this page never sees a key.
        </p>
      </section>
      {done ? (
        <Notice tone="ok">
          <b>Setup is complete on {chain.name}.</b> {DEPLOY ? "Launches can be made." : "Tell the HEXTRACE developer, so the launch list starts scanning from this block."}
        </Notice>
      ) : null}
      <section className="lp-sec">
        <dl className="lp-rows">
          {STEPS.map((s, i) => {
            const there = q.data?.[s.key];
            const blocked = STEPS.slice(0, i).some((p) => !q.data?.[p.key]);
            return (
              <div key={s.key} className={`lp-row hx-setup ${there ? "is-read" : ""}`}>
                <dt>
                  <StateDot state={there ? "read" : "unknown"} label={there ? "deployed" : "not deployed"} /> {i + 1}. {s.title}
                  <small>{s.gas}</small>
                </dt>
                <dd>
                  <p>{s.what}</p>
                  <p className="mono hx-sub">
                    {NETWORK === "mainnet" ? (
                      <a href={explorerAddress(OWN[s.key].address)} target="_blank" rel="noopener noreferrer">
                        {OWN[s.key].address}
                      </a>
                    ) : (
                      OWN[s.key].address
                    )}{" "}
                    · {there ? "deployed" : "not deployed yet"}
                  </p>
                  {!there && q.data ? (
                    !onChain ? (
                      <Notice>Connect a wallet on {chain.name} first (top right).</Notice>
                    ) : blocked ? (
                      <Notice>Deploy the step above first: this contract checks that it exists.</Notice>
                    ) : (
                      <TxButton label={`Deploy the ${s.title}`} run={() => deployOwn(address!, CREATE2_DEPLOYER, OWN[s.key].deployData)} done={{ title: `${s.title} deployed`, body: `It now lives at ${short(OWN[s.key].address)}.` }} />
                    )
                  ) : null}
                </dd>
              </div>
            );
          })}
        </dl>
        <p className="hx-sub">At today&apos;s gas (about 0.1 gwei) the three together cost well under 0.001 ETH. Each launch afterwards is paid by its creator.</p>
      </section>
    </>
  );
}
