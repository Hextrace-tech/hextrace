"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { encodeAbiParameters, keccak256, type Address } from "viem";
import { BrandIcon } from "@/components/Brand";
import { TokenMark } from "@/components/TokenMark";
import { NeedsDeploy, Notice, TxButton, eta, useClient, useRate } from "@/components/launchpad/ui";
import { PreSignLine, PreSignSection, usePreSign } from "@/components/launchpad/PreSign";
import { launch } from "@/lib/launch/actions";
import { ccaFactoryAbi, uerc20FactoryAbi } from "@/lib/launch/abi";
import { INSTANT } from "@/lib/launch/config";
import { RULES, chain, short, type Deployment } from "@/lib/launch/net";
import { isTokenImage, shrinkImage } from "@/lib/launch/image";
import { checkInstant, instantCalldata, launchCalldata, plan, type LaunchForm, type PlanError } from "@/lib/launch/plan";
import { getLogsChunked } from "@/lib/launch/logs";
import { fmtEth, fmtPrice, fmtToken, Q96 } from "@/lib/launch/price";
import { Kicker, type GlyphName } from "@/components/Glyph";

/* eslint-disable @next/next/no-img-element */

export type Mode = "instant" | "sale";

const START: LaunchForm = {
  name: "",
  symbol: "",
  description: "",
  website: "",
  image: "",
  x: "",
  supply: "1000000000",
  floorPrice: "0.000000001",
  minRaise: "0.5",
  durationMin: "60",
  startInMin: "10",
};
const STARTS = [
  { min: 10, label: "10 min" },
  { min: 60, label: "1 hour" },
  { min: 360, label: "6 hours" },
  { min: 1440, label: "1 day" },
];
const DURATIONS = [
  { min: 30, label: "30 min" },
  { min: 60, label: "1 hour" },
  { min: 360, label: "6 hours" },
  { min: 1440, label: "1 day" },
  { min: 4320, label: "3 days" },
];

/** One create page per launch type, so the choice made on /launchpad stays made. */
export function CreatePage({ mode }: { mode: Mode }) {
  const other = mode === "instant" ? "sale" : "instant";
  return (
    <>
      <nav className="lp-crumbs mono" aria-label="Breadcrumb">
        <Link href="/launchpad">Launch</Link>
        <span aria-hidden>/</span>
        <span className="c-faint">{mode === "instant" ? "Instant launch" : "Fair launch"}</span>
      </nav>
      <header className="hx-new-head">
        <p className="eyebrow mono">
          <span aria-hidden>◆</span>{" "}
          {mode === "instant" ? "Instant launch · trades in the launch block" : "Fair launch · a sale first, then the pool"}
        </p>
        <h1 className="page-title">
          {mode === "instant" ? (
            <>
              Launch it, <em>trading at once.</em>
            </>
          ) : (
            <>
              Sell it first, <em>then it trades.</em>
            </>
          )}
        </h1>
        <p className="sec-lede">
          {mode === "instant"
            ? "Fill in the token, check the preview, sign once. The whole supply goes into a Uniswap pool that is locked for good, and you earn 0.25% of every swap."
            : "Fill in the token, the sale and its target, sign once. If the target is reached the ETH raised becomes the pool; if not, every bidder is refunded."}{" "}
          <Link href={`/launchpad/new/${other}`} className="hx-switchlink">
            {mode === "instant" ? "Prefer a sale with refunds? Fair launch →" : "Want it to trade right away? Instant launch →"}
          </Link>
        </p>
      </header>
      <NeedsDeploy>{(d) => <Form d={d} mode={mode} />}</NeedsDeploy>
    </>
  );
}

function Form({ d, mode }: { d: Deployment; mode: Mode }) {
  const c = useClient();
  const rate = useRate();
  const { address, isConnected, chainId } = useConnection();
  const [f, setF] = useState<LaunchForm>(START);
  // Answers from the Telegram bot's launch questions arrive in the link (?name=…&symbol=…); the creator still checks
  // every field here and signs in their own wallet.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const from: [keyof LaunchForm, string][] = [
      ["name", "name"],
      ["symbol", "symbol"],
      ["description", "desc"],
      ["website", "website"],
      ["x", "x"],
      ["supply", "supply"],
      ["floorPrice", "floor"],
      ["minRaise", "target"],
      ["startInMin", "start"],
      ["durationMin", "dur"],
    ];
    const filled = from.filter(([, k]) => q.get(k));
    if (filled.length) setF((v) => ({ ...v, ...Object.fromEntries(filled.map(([field, k]) => [field, (q.get(k) ?? "").slice(0, 300)])) }));
  }, []);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [made, setMade] = useState<{ href: string } | null>(null);
  const set = (k: keyof LaunchForm) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((v) => ({ ...v, [k]: e.target.value }));
  const touch = (k: string) => setTouched((t) => (t.has(k) ? t : new Set(t).add(k)));

  const sale = plan(f, rate.data?.head ?? 0n, rate.data?.perSecond ?? 0);
  const errors: PlanError[] = mode === "instant" ? checkInstant(f) : sale.ok ? [] : sale.errors;
  const errorOf = (k: string) => errors.find((e) => e.field === k)?.msg;
  const shown = (k: string) => (touched.has(k) ? errorOf(k) : undefined);
  const p = mode === "sale" && sale.ok ? sale.plan : null;
  const valid = mode === "instant" ? errors.length === 0 : !!p;

  // The token address follows from (name, symbol, the launcher, the creator's graffiti), so it is known before signing.
  const token = useQuery({
    queryKey: ["predict", f.name, f.symbol, address],
    enabled: !!address && !!f.name.trim() && /^[A-Za-z0-9]{1,11}$/.test(f.symbol),
    queryFn: async () => {
      const graffiti = keccak256(encodeAbiParameters([{ type: "address" }], [address!]));
      const t = await c.readContract({
        address: d.uerc20Factory,
        abi: uerc20FactoryAbi,
        functionName: "getUERC20Address",
        args: [f.name.trim(), f.symbol.trim(), 18, d.launcher, graffiti],
      });
      const code = await c.getCode({ address: t });
      return { token: t, taken: !!code && code !== "0x" };
    },
  });
  const ready = valid && isConnected && !!address && chainId === chain.id && !!token.data && !token.data.taken;

  // Pre-sign check: everything the launch transaction depends on, then the exact transaction the button would send.
  const preKey = JSON.stringify([
    mode,
    address,
    token.data?.token,
    f.name,
    f.symbol,
    f.description,
    f.website,
    f.image.length,
    f.image.slice(-40),
    f.x,
    f.supply,
    f.floorPrice,
    f.minRaise,
    f.durationMin,
    f.startInMin,
  ]);
  const pre = usePreSign(preKey, ready && !made, () => {
    if (!address || !token.data) return null;
    const t = token.data.token;
    const symbol = f.symbol.trim();
    if (mode === "instant") return { mode, creator: address, token: t, symbol, data: instantCalldata(f, address, t) };
    return p ? { mode, creator: address, token: t, symbol, data: launchCalldata(f, p, address, t), plan: p } : null;
  });

  async function found(t: Address) {
    if (mode === "instant") {
      setMade({ href: `/launchpad/token?t=${t}` });
      return;
    }
    const logs = await getLogsChunked(c, { address: d.ccaFactory, event: ccaFactoryAbi[0], args: { token: t }, fromBlock: BigInt(d.deployBlock) });
    if (logs.length) setMade({ href: `/launchpad/auction?a=${(logs[0].args as { auction: Address }).auction}` });
  }

  const supply =
    mode === "instant" ? INSTANT.supply : (p?.supply ?? (/^\d{1,30}$/.test(f.supply.trim()) ? BigInt(f.supply.trim()) * 10n ** 18n : 0n));
  const sym = f.symbol.trim() || "SYMBOL";

  return (
    <div className="lp-body hx-new">
      <div className="lp-main">
        <section className="lp-sec">
          <Head
            icon="hexagon"
            title="The token"
            lede="Name, symbol and supply are written into the token once and can never change. The picture and links are stored inside the token too."
          />
          <Picture value={f.image} onChange={(image) => setF((v) => ({ ...v, image }))} error={shown("image")} />
          <div className="hx-grid2">
            <Field label="Name" error={shown("name")}>
              <input value={f.name} onChange={set("name")} onBlur={() => touch("name")} placeholder="Basalt" maxLength={40} />
            </Field>
            <Field label="Symbol" error={shown("symbol")}>
              <input
                value={f.symbol}
                onChange={(e) => setF((v) => ({ ...v, symbol: e.target.value.toUpperCase() }))}
                onBlur={() => touch("symbol")}
                placeholder="BSLT"
                maxLength={11}
              />
            </Field>
          </div>
          <Field label="Description" hint="optional">
            <textarea value={f.description} onChange={set("description")} rows={3} maxLength={280} placeholder="What is this token for?" />
          </Field>
          <div className="hx-grid2">
            <Field label="Website" hint="optional, https only">
              <input value={f.website} onChange={set("website")} placeholder="https://" />
            </Field>
            <Field label="X profile" hint="optional" error={shown("x")}>
              <input value={f.x} onChange={set("x")} onBlur={() => touch("x")} placeholder="@yourtoken" />
            </Field>
          </div>
          {mode === "instant" ? (
            <p className="hx-fixed mono">Supply: 1,000,000,000 {sym} (fixed by Uniswap&apos;s InstantLaunchStrategy)</p>
          ) : (
            <Field label="Total supply" hint="half is sold in the sale, half goes into the pool" error={shown("supply")}>
              <input inputMode="numeric" value={f.supply} onChange={set("supply")} onBlur={() => touch("supply")} />
              <span className="mono">{sym}</span>
            </Field>
          )}
        </section>

        {mode === "sale" ? (
          <>
            <section className="lp-sec">
              <Head icon="timer" title="The sale" lede="Counted in Ethereum blocks (one every 12 seconds), so the times are close estimates." />
              <Choice label="Opens in" options={STARTS} value={Number(f.startInMin)} onPick={(m) => setF((v) => ({ ...v, startInMin: String(m) }))} />
              <Choice
                label="Runs for"
                options={DURATIONS}
                value={Number(f.durationMin)}
                onPick={(m) => setF((v) => ({ ...v, durationMin: String(m) }))}
              />
              {shown("durationMin") || errorOf("durationMin") ? <p className="hx-err">{errorOf("durationMin")}</p> : null}
            </section>
            <section className="lp-sec">
              <Head
                icon="target"
                title="Price and target"
                lede="The starting price is the lowest price anyone can pay. Miss the target and every bidder takes back 100% of their ETH; no pool is made."
              />
              <div className="hx-grid2">
                <Field label="Starting price" hint="ETH per token" error={shown("floorPrice")}>
                  <input inputMode="decimal" value={f.floorPrice} onChange={set("floorPrice")} onBlur={() => touch("floorPrice")} />
                  <span className="mono">ETH</span>
                </Field>
                <Field label="Target" hint="minimum ETH raised" error={shown("minRaise")}>
                  <input inputMode="decimal" value={f.minRaise} onChange={set("minRaise")} onBlur={() => touch("minRaise")} />
                  <span className="mono">ETH</span>
                </Field>
              </div>
              {p ? (
                <p className="hx-sub">
                  If every token in the sale sold at the starting price, it would raise{" "}
                  <b className="mono">{fmtEth((p.auctionSupply * p.floorQ96) / Q96, 3)} ETH</b>. Bids above the starting price raise more.
                </p>
              ) : null}
            </section>
          </>
        ) : (
          <section className="lp-sec">
            <Head icon="pool" title="The pool" lede="Fixed for every instant launch. Nothing to set." />
            <dl className="lp-rows">
              <Fact k="Pool" v={`Uniswap v4, ETH/${sym}, ${INSTANT.lpFee / 10_000}% fee, no hook`} />
              <Fact k="Opening price" v="About 2.5 ETH for the whole supply (tick 198,050, Uniswap's default)" />
              <Fact k="Liquidity" v="The whole supply as one-sided LP, locked in the FeeSplitter for good" />
              <Fact k="You receive" v="No tokens. The swap fee of every trade, claimable from the vault" />
            </dl>
          </section>
        )}

        <PreSignSection s={pre} ready={ready} mode={mode} />
      </div>

      <aside className="lp-side">
        <div className="lp-card hx-preview">
          <p className="lp-card-k mono">Preview</p>
          <div className="hx-preview__row">
            <span className="tlogo" style={{ width: 44, height: 44 }}>
              {isTokenImage(f.image) ? (
                <img src={f.image} alt="" width={44} height={44} />
              ) : (
                <TokenMark address={token.data?.token ?? address ?? null} size={44} />
              )}
              <span className="tlogo-badge">
                <BrandIcon name="ethereum" size={18} />
              </span>
            </span>
            <span>
              <b>
                {sym}
                <span className="c-faint">/ETH</span>
              </b>
              <small>{f.name.trim() || "Token name"}</small>
            </span>
            <span className={`lt-chip ${mode === "instant" ? "lt-chip-mist" : ""}`}>{mode === "instant" ? "Instant" : "Fair launch"}</span>
          </div>
          <dl className="hx-kvs">
            <Kv k="Supply" v={supply ? `${fmtToken(supply)} ${sym}` : "–"} />
            {mode === "sale" && p ? (
              <>
                <Kv k="In the sale / in the pool" v={`${fmtToken(p.auctionSupply)} / ${fmtToken(p.lpReserve)}`} />
                <Kv k="Starting price" v={`${fmtPrice(p.floorQ96)} ETH`} />
                <Kv k="Target" v={`${fmtEth(p.minRaise, 3)} ETH`} />
                <Kv
                  k="Opens"
                  v={eta(BigInt(Math.round(Number(f.startInMin) * 5)), rate.data?.perSecond)}
                  sub={`block ${p.startBlock.toLocaleString("en-US")}`}
                />
                <Kv
                  k="Runs"
                  v={`${p.durationBlocks.toLocaleString("en-US")} blocks`}
                  sub={`≈${Number(f.durationMin) >= 120 ? `${Math.round(Number(f.durationMin) / 60)} h` : `${f.durationMin} min`}`}
                />
              </>
            ) : null}
            {mode === "instant" ? <Kv k="Trading" v="from the launch block" /> : null}
            <Kv k="Your swap fee" v={`${(mode === "instant" ? INSTANT.lpFee : RULES.poolFee) / 10_000}%`} />
            <Kv
              k="Token address"
              v={token.data ? short(token.data.token) : "–"}
              sub={made ? "launched" : token.data?.taken ? "taken: change the name or symbol" : "known before you sign"}
            />
          </dl>
          {made ? (
            <Notice tone="ok">
              <b>Your token is on chain.</b> <Link href={made.href}>{mode === "instant" ? "Open its page →" : "Open the sale →"}</Link> ·{" "}
              <Link href="/launchpad/mine">All your launches →</Link>
            </Notice>
          ) : !isConnected ? (
            <Notice>Connect a wallet to sign (top right).</Notice>
          ) : chainId !== chain.id ? (
            <Notice tone="warn">Switch your wallet to {chain.name}.</Notice>
          ) : (
            <>
              <PreSignLine s={pre} ready={ready} />
              <TxButton
                large
                label={mode === "instant" ? "Sign and launch now" : "Sign and schedule the sale"}
                disabled={!ready || !!pre.blocking}
                run={() =>
                  launch(
                    address!,
                    d,
                    mode === "instant" ? instantCalldata(f, address!, token.data!.token) : launchCalldata(f, p!, address!, token.data!.token),
                  )
                }
                onDone={() => found(token.data!.token)}
                done={{
                  title: "Your token is on chain",
                  body: mode === "instant" ? `${f.symbol} trades from this block.` : `${f.symbol}'s sale opens on schedule.`,
                }}
              />
            </>
          )}
          {!valid && touched.size > 0 ? <p className="hx-err">{errors[0]?.msg}</p> : null}
          <p className="hx-sub">
            One transaction from your wallet to Uniswap&apos;s Liquidity Launcher. Nobody can change these settings after you sign, including you.
          </p>
        </div>
      </aside>
    </div>
  );
}

function Head({ icon, title, lede }: { icon: GlyphName; title: string; lede: string }) {
  return (
    <header className="lp-sec-head">
      <p className="mono">
        <Kicker icon={icon} />
      </p>
      <h2>{title}</h2>
      <p className="lp-lede">{lede}</p>
    </header>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="hx-field">
      <span className="hx-field__k">
        {label} {hint ? <small className="c-faint">{hint}</small> : null}
      </span>
      <span className={`hx-input ${error ? "is-bad" : ""}`}>{children}</span>
      {error ? <small className="c-ember">{error}</small> : null}
    </label>
  );
}

function Choice({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: { min: number; label: string }[];
  value: number;
  onPick: (m: number) => void;
}) {
  return (
    <div className="hx-field">
      <span className="hx-field__k">{label}</span>
      <span className="hx-chipset" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.min}
            type="button"
            role="radio"
            aria-checked={value === o.min}
            className={value === o.min ? "is-on" : ""}
            onClick={() => onPick(o.min)}
          >
            {o.label}
          </button>
        ))}
      </span>
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div className="lp-row">
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function Kv({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="hx-kv">
      <dt>{k}</dt>
      <dd className="mono">
        {v}
        {sub ? <small>{sub}</small> : null}
      </dd>
    </div>
  );
}

/** The token picture: cropped and shrunk in this browser, then stored inside the token as a small data: URI. */
function Picture({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => setMsg(""), [value]);
  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await shrinkImage(file));
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="hx-pic">
      <span className="hx-pic__img">{isTokenImage(value) ? <img src={value} alt="" /> : <span aria-hidden>?</span>}</span>
      <span className="hx-pic__text">
        <b>Token picture</b>
        <small className="c-faint">PNG, JPG, WebP or GIF · cropped square, stored inside the token</small>
        {msg || error ? <small className="c-ember">{msg || error}</small> : null}
      </span>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => pick(e.target.files?.[0])} />
      <span className="hx-pic__btns">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? "Shrinking…" : value ? "Change" : "Choose"}
        </button>
        {value ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange("")}>
            Remove
          </button>
        ) : null}
      </span>
    </div>
  );
}
