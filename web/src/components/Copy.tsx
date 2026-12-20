"use client";

import { useState } from "react";

/** Copies an address or hash. The icon turns into a tick for a moment so the click is visibly confirmed. */
export function Copy({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`copy ${done ? "is-done" : ""}`}
      aria-label={done ? "Copied" : `Copy ${label}`}
      title={done ? "Copied" : `Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          window.setTimeout(() => setDone(false), 1400);
        } catch {
          // Clipboard can be blocked (http on a phone, for example); the address stays selectable as text.
        }
      }}
    >
      {done ? (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
          <path d="m2.5 6.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
          <rect x="3.75" y="3.75" width="6.5" height="6.5" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8.25 2.5V2.25A1.25 1.25 0 0 0 7 1H2.25A1.25 1.25 0 0 0 1 2.25V7a1.25 1.25 0 0 0 1.25 1.25h.25" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      )}
    </button>
  );
}
