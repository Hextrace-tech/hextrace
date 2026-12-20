"use client";

import { useEffect, useState } from "react";
import { SAMPLE } from "@/lib/sample";
import { CountUp, Scramble } from "./Motion";

/** The block stamp on the landing: the engine's current block when it runs, the sample block otherwise. */
export function LiveBlock() {
  const [head, setHead] = useState<{ number: number; live: boolean }>({ number: SAMPLE.block, live: false });

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/hx/status", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((s: { indexer?: { head: string | null } } | null) => {
          if (alive && s?.indexer?.head) setHead({ number: Number(s.indexer.head), live: true });
        })
        .catch(() => {});
    load();
    const t = window.setInterval(load, 12_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);

  return (
    <>
      <p className="mono c-faint">{head.live ? "Latest block read" : "Pinned to block (sample)"}</p>
      <p className="block-num">
        <CountUp to={head.number} />
      </p>
      <p className="block-hash">
        <Scramble text={head.live ? "engine running · Ethereum mainnet" : "0x9f2c4d1be07a35c8e1a7"} />
      </p>
    </>
  );
}
