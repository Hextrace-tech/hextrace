"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogoMark } from "./Logo";

// The address box from the hero and the closing section. It asks the local engine for the launch and opens its
// report. Nothing typed here leaves this computer except as a lookup to the engine.
export function InspectBox({ placeholder, id = "inspect-input" }: { placeholder: string; id?: string }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="inspect"
      onSubmit={async (e) => {
        e.preventDefault();
        const q = value.trim();
        if (!/^0x([0-9a-fA-F]{40}|[0-9a-fA-F]{64})$/.test(q)) {
          setNote("Paste a launch transaction hash, a v4 pool ID, or a token or pool address.");
          return;
        }
        setBusy(true);
        setNote("Reading the chain…");
        try {
          const res = await fetch(`/hx/find?q=${encodeURIComponent(q)}`);
          const body = (await res.json().catch(() => null)) as { ids?: string[]; error?: string } | null;
          if (!res.ok || !body) setNote(body?.error ?? "The HEXTRACE engine is not running on this computer.");
          else if (!body.ids?.length) setNote("No Uniswap launch found for that. For older launches, paste the launch transaction hash.");
          else router.push(`/launch/${body.ids[0]}`);
        } catch {
          setNote("The HEXTRACE engine is not running on this computer.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor={id} className="sr-only">
        Address, pool ID or transaction hash
      </label>
      <div className="inspect-row">
        <LogoMark size={18} tone="ink" className="inspect-icon" />
        <input
          id={id}
          className="mono"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setNote("");
          }}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
        />
        <button className={`inspect-go ${busy ? "is-busy" : ""}`} type="submit" aria-label="Inspect" disabled={busy}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
            <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <div className="inspect-foot">
        <span className="inspect-tag mono">
          <i aria-hidden /> Ethereum mainnet
        </span>
        <span className="inspect-tag mono">Uniswap v2 · v3 · v4 · CCA</span>
        <span className="inspect-note" aria-live="polite">
          {note}
        </span>
      </div>
    </form>
  );
}
