"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { type LaunchRow, ago, pct, quoteName, short } from "@/lib/engine";
import { Select } from "./Select";
import { TokenLogo } from "./TokenLogo";

// ---------- one plain status per launch ----------

type Tone = "sea" | "gold" | "ember" | "mist" | "wait";
type Status = { tone: Tone; label: string; detail: string };

/** A short status built only from facts. Colour follows the size of a number, never a judgement about people. */
export function statusOf(r: LaunchRow): Status {
  const s = r.summary;
  if (!r.checks || !s) return { tone: "wait", label: "Reading…", detail: "First report within a block or two" };
  const sell = s.sell;
  if (sell.state === "read") {
    const loss = sell.lossBps ?? 0;
    return { tone: loss <= 300 ? "sea" : loss < 1500 ? "gold" : "ember", label: "Sold back", detail: `Test round trip lost ${pct(loss)}` };
  }
  if (sell.state === "revert") {
    if (/no tokens arrived/.test(sell.reason ?? ""))
      return { tone: "ember", label: "No tokens", detail: s.liquidity.active === "0" ? "No liquidity at the current price" : "A test buy returned no tokens" };
    return { tone: "ember", label: `${sell.step === "sell" ? "Sell" : sell.step === "buy" ? "Buy" : "Approve"} reverts`, detail: sell.reason ?? "No reason given" };
  }
  if (/^Only /.test(sell.reason ?? "")) return { tone: "mist", label: "Not tested", detail: `${quoteName(r.quote)} pair, not simulated yet` };
  return { tone: "mist", label: "Unknown", detail: "Simulation could not run" };
}

// ---------- filters and sorting ----------

const FILTERS = [
  { key: "all", label: "All" },
  { key: "eth", label: "ETH pairs" },
  { key: "ok", label: "Sold back" },
  { key: "stop", label: "Reverts / no tokens" },
  { key: "first", label: "Busy first blocks" },
  { key: "hook", label: "v4 hook" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const SORTS = [
  { key: "new", label: "Newest" },
  { key: "loss", label: "Highest round-trip loss" },
  { key: "first", label: "Most bought in first blocks" },
  { key: "hook", label: "Most hook permissions" },
] as const;
type SortKey = (typeof SORTS)[number]["key"];

const isEth = (r: LaunchRow) => ["ETH", "WETH"].includes(quoteName(r.quote));

const keep = (r: LaunchRow, f: FilterKey) => {
  if (f === "all") return true;
  if (f === "eth") return isEth(r);
  if (f === "ok") return r.summary?.sell.state === "read";
  if (f === "stop") return r.summary?.sell.state === "revert";
  if (f === "hook") return !!r.summary?.hook;
  return (r.summary?.firstBlocks.shareBps ?? 0) >= 2000;
};

const sorter: Record<SortKey, (a: LaunchRow, b: LaunchRow) => number> = {
  new: (a, b) => b.block - a.block,
  loss: (a, b) => (b.summary?.sell.lossBps ?? -1) - (a.summary?.sell.lossBps ?? -1),
  first: (a, b) => (b.summary?.firstBlocks.shareBps ?? -1) - (a.summary?.firstBlocks.shareBps ?? -1),
  hook: (a, b) => (b.summary?.hook?.set ?? -1) - (a.summary?.hook?.set ?? -1),
};

type Recent = { hour: { all: number; tokens: number }; day: { all: number; tokens: number } } | null;

// ---------- the board ----------

export function LiveFeed({
  initial,
  initialHead,
  initialRecent,
  initialFilter,
}: {
  initial: LaunchRow[];
  initialHead: string | null;
  initialRecent?: Recent;
  initialFilter?: string;
}) {
  const router = useRouter();
  const [all, setAll] = useState(initial);
  const [head, setHead] = useState(initialHead);
  const [recent, setRecent] = useState<Recent>(initialRecent ?? null);
  const [filter, setFilter] = useState<FilterKey>(FILTERS.some((f) => f.key === initialFilter) ? (initialFilter as FilterKey) : "all");
  const [sort, setSort] = useState<SortKey>("new");
  const [q, setQ] = useState("");
  const [offline, setOffline] = useState(false);
  const [show, setShow] = useState(40);
  const seen = useRef(new Set(initial.map((r) => r.id)));
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/hx/launches?limit=200", { cache: "no-store" });
        if (!res.ok) throw new Error();
        const body = (await res.json()) as { launches: LaunchRow[]; head: string | null; recent?: Recent };
        if (!alive) return;
        const added = body.launches.filter((r) => !seen.current.has(r.id)).map((r) => r.id);
        added.forEach((id) => seen.current.add(id));
        if (added.length) setFresh(new Set(added));
        setAll(body.launches);
        setHead(body.head);
        setRecent(body.recent ?? null);
        setOffline(false);
      } catch {
        if (alive) setOffline(true);
      }
    };
    const id = window.setInterval(load, 12_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  // Pools where neither side is a known quote asset (often bots creating many pools at once) are counted, not listed.
  const rows = useMemo(() => all.filter((r) => r.token), [all]);
  const hidden = all.length - rows.length;
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, rows.filter((r) => keep(r, f.key)).length])) as Record<FilterKey, number>, [rows]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter((r) => keep(r, filter))
      .filter((r) => !needle || (r.summary?.symbol ?? r.symbol ?? "").toLowerCase().includes(needle) || (r.token ?? "").toLowerCase().includes(needle))
      .sort(sorter[sort]);
  }, [rows, filter, sort, q]);

  return (
    <div className="lt">
      {/* Top bar: live numbers, like a terminal header */}
      <div className="lt-stats mono">
        <span className="lt-live">
          <i className={`live-dot ${offline ? "is-off" : ""}`} aria-hidden />
          {offline ? "engine not reachable" : `block ${head ? Number(head).toLocaleString("en-US") : "…"}`}
        </span>
        <span>
          <b>{recent?.hour.tokens ?? "—"}</b> launches / hour
        </span>
        <span>
          <b>{recent?.day.tokens ?? "—"}</b> today
        </span>
        <span className="c-sea">
          <b>{counts.ok}</b> sold back
        </span>
        <span className="c-ember">
          <b>{counts.stop}</b> blocked or empty
        </span>
        {hidden ? <span className="c-faint">{hidden} token-less pools hidden</span> : null}
      </div>

      {/* Toolbar */}
      <div className="lt-bar">
        <div className="lt-tabs" role="tablist" aria-label="Filter launches">
          {FILTERS.map((f) => (
            <button key={f.key} role="tab" aria-selected={filter === f.key} className={filter === f.key ? "is-on" : ""} onClick={() => setFilter(f.key)}>
              {f.label}
              <span className="mono">{counts[f.key]}</span>
            </button>
          ))}
        </div>
        <div className="lt-tools">
          <label className="lt-search">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
              <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.6" />
              <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <span className="sr-only">Search launches</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Symbol or address" spellCheck={false} />
          </label>
          <Select label="Sort" value={sort} options={SORTS} onChange={setSort} />
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="feed-empty">{rows.length ? "No launch matches right now." : "No launches stored yet. The engine adds them as blocks arrive."}</p>
      ) : (
        <div className="lt-table" role="table" aria-label="Recent launches">
          <div className="lt-row lt-head mono" role="row">
            <span role="columnheader">Launch</span>
            <span role="columnheader">Round trip</span>
            <span role="columnheader">First 3 blocks</span>
            <span role="columnheader">Pool now</span>
            <span role="columnheader">Hook</span>
            <span role="columnheader">Facts</span>
            <span role="columnheader">Age</span>
          </div>
          {shown.slice(0, show).map((r) => (
            <Row key={r.id} r={r} head={head} fresh={fresh.has(r.id)} onOpen={() => router.push(`/launch/${r.id}`)} />
          ))}
        </div>
      )}
      {shown.length > show ? (
        <div className="more-wrap">
          <button className="btn btn-light btn-sm" onClick={() => setShow((n) => n + 40)}>
            Show more ({shown.length - show})
          </button>
        </div>
      ) : null}

      <details className="howto">
        <summary>
          <span>How to read this table</span>
          <span className="mono c-faint">30-second guide</span>
        </summary>
        <div className="howto-body">
          <div>
            <b>Round trip</b>
            <p>A test wallet buys 0.05 ETH of the token and sells all of it back in a simulation. The % is what did not come back: pool fee, token tax and hook fee together.</p>
          </div>
          <div>
            <b>First 3 blocks</b>
            <p>Share of all tokens bought in the launch block and the two after it, and by how many wallets.</p>
          </div>
          <div>
            <b>Pool now</b>
            <p>ETH sitting in the pool (v2, v3), or whether a v4 pool has liquidity at the current price.</p>
          </div>
          <div>
            <b>Hook</b>
            <p>14 squares, one per permission a Uniswap v4 hook can have. Red ones can change how much you receive.</p>
          </div>
          <div>
            <b>Facts</b>
            <p>Read from the chain at one block. Unknown means it could not be read, never that it is fine.</p>
          </div>
        </div>
      </details>
    </div>
  );
}

function Row({ r, head, fresh, onOpen }: { r: LaunchRow; head: string | null; fresh: boolean; onOpen: () => void }) {
  const s = r.summary;
  const st = statusOf(r);
  const symbol = s?.symbol ?? r.symbol ?? short(r.token, 6, 4);
  const loss = s?.sell.state === "read" ? (s.sell.lossBps ?? 0) : null;
  const later = s?.sellLater.state === "read" ? (s.sellLater.lossBps ?? 0) : null;
  const first = s?.firstBlocks.state === "read" ? (s.firstBlocks.shareBps ?? 0) : null;
  const bits = s?.hook?.flags;
  const age = Number(head ?? r.block) - r.block;
  const pool = s?.liquidity;
  const poolText =
    !pool || pool.state !== "read"
      ? "—"
      : pool.active === "0"
        ? "0 at price"
        : pool.quoteReserve
          ? `${Number(BigInt(pool.quoteReserve) / 10n ** 14n) / 10_000} ETH`
          : "in range";
  const version = r.protocol.replace("uniswap-", "");
  const fee = s?.fee?.kind === "dynamic" ? "dynamic" : s?.fee?.kind === "static" ? `${s.fee.percent}%` : null;

  return (
    <a
      href={`/launch/${r.id}`}
      className={`lt-row lt-item ${fresh ? "is-fresh" : ""}`}
      role="row"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        onOpen();
      }}
    >
      <span className="lt-launch" role="cell">
        <TokenLogo logo={s?.logo} address={r.token} quote={r.quote} size={38} />
        <span className="lt-name">
          <span className="lt-line1">
            <b>
              {symbol}
              <span className="c-faint">/{quoteName(r.quote)}</span>
            </b>
            <span className="lt-chip">{version}</span>
            {fee ? <span className={`lt-chip ${fee === "dynamic" ? "lt-chip-mist" : ""}`}>fee {fee}</span> : null}
            {age <= 15 ? <span className="lt-new mono">NEW</span> : null}
          </span>
          <span className="lt-line2">
            <span className={`lt-pill pill-${st.tone}`} title={st.detail}>
              <i aria-hidden /> {st.label}
            </span>
            <span className="lt-detail">{st.detail}</span>
            {s?.funding?.state === "read" ? (
              <span className="lt-pill pill-plain lt-fund" title="Where the token creator's first ETH came from">
                {s.funding.stoppedAt ? `funded via ${s.funding.stoppedAt}` : `${s.funding.hops} funding hops`}
              </span>
            ) : null}
          </span>
        </span>
      </span>

      <span className="lt-num" role="cell">
        {loss === null ? (
          <span className="c-faint">—</span>
        ) : (
          <>
            <b className={loss <= 300 ? "c-sea" : loss < 1500 ? "c-gold" : "c-ember"}>{pct(loss)}</b>
            {later !== null && later !== loss ? <small className="c-faint">{pct(later)} after 20 blocks</small> : <small className="c-faint">same after 20 blocks</small>}
          </>
        )}
      </span>

      <span className="lt-num" role="cell">
        {first === null ? (
          <span className="c-faint">—</span>
        ) : (
          <>
            <b className={first >= 5000 ? "c-ember" : first >= 2000 ? "c-gold" : ""}>{first === 0 ? "0%" : pct(first)}</b>
            <span className="lt-bar-mini" aria-hidden>
              <i style={{ width: `${Math.min(100, first / 100)}%` }} className={first >= 5000 ? "is-ember" : first >= 2000 ? "is-gold" : ""} />
            </span>
            <small className="c-faint">{s?.firstBlocks.wallets ?? 0} wallets</small>
          </>
        )}
      </span>

      <span className="lt-num" role="cell">
        <b className={poolText === "0 at price" ? "c-ember" : ""} title={poolText === "0 at price" ? "No liquidity at the current price; trades fill only from ranges further along the curve" : undefined}>
          {poolText}
        </b>
        {pool?.lpFeeNow !== undefined ? <small className="c-faint">LP fee {(pool.lpFeeNow / 10_000).toFixed(2)}%</small> : null}
      </span>

      <span className="lt-num" role="cell">
        {bits === undefined ? (
          <span className="c-faint">{r.protocol === "uniswap-v4" ? "none" : "—"}</span>
        ) : (
          <>
            <b>{s!.hook!.set}/14</b>
            <span className="bits14 bits14-sm" aria-hidden>
              {Array.from({ length: 14 }, (_, i) => {
                const bit = 13 - i;
                const on = (bits >> bit) & 1;
                return <i key={bit} className={`${on ? "on" : ""} ${bit <= 3 ? "delta" : ""}`} />;
              })}
            </span>
          </>
        )}
      </span>

      <span className="lt-num lt-facts mono" role="cell">
        {r.tally ? (
          <>
            <span>
              <i className="dot dot-read" /> {r.tally.read}
            </span>
            <span>
              <i className="dot dot-unknown" /> {r.tally.unknown}
            </span>
          </>
        ) : (
          <span className="c-faint">queued</span>
        )}
      </span>

      <span className="lt-num lt-age mono" role="cell">
        {ago(r.block, head)}
      </span>
    </a>
  );
}
