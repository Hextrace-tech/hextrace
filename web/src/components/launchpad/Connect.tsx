"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { chain, explorerAddress, NETWORK, short } from "@/lib/launch/net";

/** Wallet button with a small menu. The app never sees a key: the wallet signs, the app only asks. */
export function Connect() {
  const { address, isConnected, chainId } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const disconnect = useDisconnect();
  const switchChain = useSwitchChain();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  // Wallet state only exists in the browser; render a placeholder of the same size until then.
  if (!mounted) return <span className="hx-wallet__chip" aria-hidden="true" style={{ width: 120 }} />;

  const wrongChain = isConnected && chainId !== chain.id;
  const named = connectors.filter((c) => c.id !== "injected");
  const list = named.length > 0 ? named : connectors;

  return (
    <div className="hx-wallet" ref={box}>
      {isConnected && address ? (
        <button type="button" className="hx-wallet__chip" data-warn={wrongChain || undefined} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
          <i aria-hidden="true" />
          {short(address)}
        </button>
      ) : (
        <button type="button" className="btn btn-gold btn-sm" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)} disabled={connect.isPending}>
          {connect.isPending ? "Connecting…" : "Connect wallet"}
        </button>
      )}

      {open && (
        <div className="hx-menu" role="menu">
          {isConnected && address ? (
            <>
              <p className="hx-menu__label">Connected</p>
              <p className="hx-menu__addr">{address}</p>
              {wrongChain && (
                <button type="button" role="menuitem" className="hx-menu__item" onClick={() => switchChain.mutate({ chainId: chain.id })}>
                  Switch to {chain.name}
                </button>
              )}
              <Link role="menuitem" className="hx-menu__item" href="/launchpad/mine" onClick={() => setOpen(false)}>
                My launches
              </Link>
              <Link role="menuitem" className="hx-menu__item" href="/launchpad/bids" onClick={() => setOpen(false)}>
                My bids
              </Link>
              {NETWORK === "mainnet" && (
                <a role="menuitem" className="hx-menu__item" href={explorerAddress(address)} target="_blank" rel="noopener noreferrer">
                  View on explorer ↗
                </a>
              )}
              <button
                type="button"
                role="menuitem"
                className="hx-menu__item"
                onClick={() => {
                  disconnect.mutate();
                  setOpen(false);
                }}
              >
                Disconnect
              </button>
            </>
          ) : (
            <>
              <p className="hx-menu__label">Choose a wallet</p>
              {list.map((c) => (
                <button
                  key={c.uid}
                  type="button"
                  role="menuitem"
                  className="hx-menu__item"
                  disabled={connect.isPending}
                  onClick={() => connect.mutate({ connector: c, chainId: chain.id }, { onSuccess: () => setOpen(false) })}
                >
                  {c.type === "mock" ? "Local test wallet (fork)" : c.id === "injected" ? "Browser wallet" : c.name}
                </button>
              ))}
              {connect.error && (
                <p className="hx-note tone-fail" role="alert">
                  {(connect.error.name as string) === "ProviderNotFoundError"
                    ? "No wallet found in this browser. Install a wallet extension such as Rabby or MetaMask, then reload."
                    : "The wallet did not connect. Try again."}
                </p>
              )}
              <p className="hx-menu__note">HEXTRACE never asks for a seed phrase or private key. If a page does, close it.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
