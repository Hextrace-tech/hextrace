import type { FactState } from "@/lib/engine";

/** A small round marker for a fact's state. Colour and an accessible label, never colour alone. */
export function StateDot({ state, label }: { state: FactState; label?: string }) {
  const text = label ?? (state === "read" ? "read" : state === "revert" ? "reverted" : "unknown");
  return <i className={`dot dot-${state}`} role="img" aria-label={text} title={text} />;
}
