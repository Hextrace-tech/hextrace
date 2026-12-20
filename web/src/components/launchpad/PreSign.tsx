"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { StateDot } from "@/components/Facts";
import { preSign, type PreSign, type PreState, type PreSignInput } from "@/lib/launch/presign";
import { useClient } from "./ui";
import { Kicker } from "@/components/Glyph";

const DOT: Record<PreState, "read" | "revert" | "unknown"> = { ok: "read", fail: "revert", unknown: "unknown" };
const WORD: Record<PreState, string> = { ok: "pass", fail: "fail", unknown: "unknown" };

/** Waits until a value has stopped changing for `ms`, so the check does not run on every key press. */
function useSettled<T>(value: T, ms = 900): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Runs the pre-sign check once the form is complete and has settled. `key` names everything the launch depends on;
 * `input` builds the exact transaction the Sign button would send, at the moment the check runs.
 */
export function usePreSign(key: string, ready: boolean, input: () => PreSignInput | null) {
  const c = useClient();
  const settled = useSettled(key);
  const q = useQuery({
    queryKey: ["presign", settled],
    enabled: ready && settled === key,
    staleTime: 120_000,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => {
      const i = input();
      if (!i) throw new Error("form not ready");
      return preSign(c, i);
    },
  });
  const waiting = ready && (settled !== key || q.isFetching);
  // Signing waits for a real problem only. "Unknown" never blocks, and the gas row is for the wallet to judge.
  const blocking = !waiting && q.data?.items.find((i) => i.state === "fail" && i.id !== "cost");
  return { data: settled === key ? q.data : undefined, waiting, blocking, rerun: () => q.refetch() };
}

export type PreSignState = ReturnType<typeof usePreSign>;

const tally = (r: PreSign) => ({
  ok: r.items.filter((i) => i.state === "ok").length,
  fail: r.items.filter((i) => i.state === "fail").length,
  unknown: r.items.filter((i) => i.state === "unknown").length,
});

/** The full result, in the main column under the form. */
export function PreSignSection({ s, ready, mode }: { s: PreSignState; ready: boolean; mode: "instant" | "sale" }) {
  const r = s.data;
  const t = r ? tally(r) : null;
  return (
    <section className="lp-sec hx-pre" id="presign" aria-live="polite">
      <header className="lp-sec-head">
        <p className="mono">
          <Kicker icon="play" label="Pre-sign check" />
        </p>
        <h2>Before you sign</h2>
        <p className="lp-lede">
          {mode === "instant"
            ? "Your launch runs first on a copy of Ethereum's current state, then a made-up trader buys 0.05 ETH of your token and sells it back."
            : "Your launch runs first on a copy of Ethereum's current state, then a made-up bidder bids when the sale opens and takes the ETH back after the end."}{" "}
          Nothing is signed or sent; your browser asks a public Ethereum node to simulate it.
        </p>
      </header>

      {!ready ? (
        <p className="hx-pre__wait">Fill in the token and connect a wallet. The check runs on its own.</p>
      ) : !r ? (
        <p className="hx-pre__wait">
          <span className="hx-spin" aria-hidden /> Simulating your launch…
        </p>
      ) : (
        <>
          <p className={`hx-pre__sum ${t!.fail ? "c-ember" : t!.unknown ? "c-mist" : "c-sea"}`}>
            <b className="mono">
              {t!.ok}/{r.items.length}
            </b>{" "}
            {t!.fail
              ? `pass · ${t!.fail} fail${t!.unknown ? ` · ${t!.unknown} not tested` : ""}`
              : t!.unknown
                ? `pass · ${t!.unknown} not tested`
                : "pass. It does what this page says."}
          </p>
          <dl className="lp-rows hx-pre__rows">
            {r.items.map((i) => (
              <div key={i.id} className={`lp-row is-${DOT[i.state]}`}>
                <dt>
                  <StateDot state={DOT[i.state]} label={WORD[i.state]} /> {i.label}
                </dt>
                <dd>{i.detail}</dd>
              </div>
            ))}
          </dl>
          <p className="hx-pre__foot mono">
            <span>
              Simulated from block {r.block.toLocaleString("en-US")}
              {r.withSetup ? " · HEXTRACE's contracts were set up inside the simulation" : ""}
            </span>
            <button type="button" className="hx-linkbtn" onClick={s.rerun} disabled={s.waiting}>
              {s.waiting ? "Running…" : "Run again"}
            </button>
          </p>
        </>
      )}
    </section>
  );
}

/** One line next to the Sign button. */
export function PreSignLine({ s, ready }: { s: PreSignState; ready: boolean }) {
  if (!ready) return null;
  const r = s.data;
  if (!r || s.waiting)
    return (
      <p className="hx-pre__line c-mist">
        <span className="hx-spin" aria-hidden /> Pre-sign check running…
      </p>
    );
  const t = tally(r);
  return (
    <a className={`hx-pre__line ${t.fail ? "c-ember" : t.unknown ? "c-mist" : "c-sea"}`} href="#presign">
      <StateDot state={t.fail ? "revert" : t.unknown ? "unknown" : "read"} />
      {s.blocking
        ? `Pre-sign check: ${s.blocking.label.toLowerCase()} failed. Signing is off.`
        : t.fail
          ? `Pre-sign check: ${t.ok}/${r.items.length} pass. See the gas row.`
          : `Pre-sign check: ${t.ok}/${r.items.length} pass${t.unknown ? `, ${t.unknown} not tested` : ""}.`}
    </a>
  );
}
