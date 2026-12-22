import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import wilderness from "../../../../public/art/wilderness-gifford-1866.jpg";
import { BrandIcon, type BrandName, quoteBrand } from "@/components/Brand";
import { Footer } from "@/components/Closing";
import { LogoMark } from "@/components/Logo";
import { Copy } from "@/components/Copy";
import { StateDot } from "@/components/Facts";
import { Nav } from "@/components/Nav";
import { ReportTabs } from "@/components/ReportTabs";
import { TokenLogo } from "@/components/TokenLogo";
import {
  type EngineStatus,
  type Fact,
  type LaunchDetail,
  type Report,
  PROTOCOL,
  ago,
  engine,
  eth,
  etherscan,
  pct,
  quoteName,
  short,
  units,
} from "@/lib/engine";
import { Kicker, type GlyphName } from "@/components/Glyph";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const d = await engine<LaunchDetail>(`launch/${id}`);
  const sym = d?.launch.summary?.symbol ?? d?.launch.symbol;
  const title = sym ? `${sym} · launch report · HEXTRACE` : "Launch report · HEXTRACE";
  // A shared report link previews as its proof card (/launch/<id>/card.png) once there is a report.
  if (!d?.report) return { title };
  const image = { url: `/launch/${id}/card.png`, width: 1200, height: 630 };
  return { title, openGraph: { title, images: [image] }, twitter: { card: "summary_large_image", title, images: [image.url] } };
}

type Facts = Report["facts"];
type Tone = "sea" | "gold" | "ember" | "mist" | "plain";
type RoundTrip = {
  offset: number;
  block: string;
  ethIn: string;
  tokensReceived: string;
  ethBack: string;
  lossBps: number;
  buyGas: string;
  sellGas: string;
  otherRecipients: {
    address: string;
    asset: "ETH" | "token";
    amount: string;
  }[];
};
type RoundTripRevert = {
  offset: number;
  block: string;
  step: string;
  reason: string;
  tokensReceived?: string;
};
type Trail = {
  creator: string;
  hops: {
    address: string;
    fundedBy: string | null;
    value?: string;
    label?: string;
    kind?: string;
  }[];
  stoppedAt: string | null;
  reason: string;
};
type Buyers = {
  blocks: [string, string];
  wallets: { wallet: string; block: string; shareBps: number; txs: number }[];
  totalShareBps: number;
  complete: boolean;
};

const RUNS = [
  { key: "sell.n+0", when: "Next block" },
  { key: "sell.n+5", when: "5 blocks later" },
  { key: "sell.n+10", when: "10 blocks later" },
  { key: "sell.n+20", when: "20 blocks later" },
] as const;

// The 14 v4 hook permissions in plain words, grouped by the moment they run. `delta` flags can change amounts.
const HOOK_GROUPS: {
  title: string;
  flags: { name: string; text: string; delta?: boolean }[];
}[] = [
  {
    title: "When someone trades",
    flags: [
      { name: "beforeSwap", text: "Runs before every trade" },
      { name: "afterSwap", text: "Runs after every trade" },
      {
        name: "beforeSwapReturnDelta",
        text: "Can change a trade's amounts before it runs",
        delta: true,
      },
      {
        name: "afterSwapReturnDelta",
        text: "Can change what a trader receives",
        delta: true,
      },
    ],
  },
  {
    title: "When liquidity is added",
    flags: [
      { name: "beforeAddLiquidity", text: "Runs before liquidity is added" },
      { name: "afterAddLiquidity", text: "Runs after liquidity is added" },
      {
        name: "afterAddLiquidityReturnDelta",
        text: "Can change what a provider pays in",
        delta: true,
      },
    ],
  },
  {
    title: "When liquidity is removed",
    flags: [
      {
        name: "beforeRemoveLiquidity",
        text: "Runs before liquidity is removed",
      },
      { name: "afterRemoveLiquidity", text: "Runs after liquidity is removed" },
      {
        name: "afterRemoveLiquidityReturnDelta",
        text: "Can change what a provider takes out",
        delta: true,
      },
    ],
  },
  {
    title: "Pool setup and donations",
    flags: [
      { name: "beforeInitialize", text: "Runs when the pool is created" },
      { name: "afterInitialize", text: "Runs right after the pool is created" },
      { name: "beforeDonate", text: "Runs before a donation to LPs" },
      { name: "afterDonate", text: "Runs after a donation to LPs" },
    ],
  },
];

// Plain names for the facts, used in the report history.
const FACT_NAMES: Record<string, string> = {
  "sell.n+0": "test trade",
  "sell.n+5": "test trade +5",
  "sell.n+10": "test trade +10",
  "sell.n+20": "test trade +20",
  "pool.state": "pool now",
  "pool.fee": "fee setting",
  "buyers.first3": "first buyers",
  "funding.trail": "funding trail",
  "token.totalSupply": "total supply",
  "token.owner": "owner",
  "token.code": "token code",
  "token.proxy": "token proxy",
  "token.logo": "logo",
  "hook.flags": "hook permissions",
  "hook.code": "hook code",
  "hook.proxy": "hook proxy",
};

const ZERO = /^0x0{40}$/i;
const lossTone = (bps: number): Tone => (bps <= 300 ? "sea" : bps < 1500 ? "gold" : "ember");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const brandOf = (label?: string | null): BrandName | null =>
  /binance/i.test(label ?? "") ? "binance" : /coinbase/i.test(label ?? "") ? "coinbase" : null;
const utc = (ts?: string) =>
  ts
    ? `${new Date(Number(ts) * 1000).toLocaleString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} UTC`
    : "";

/** One run of the test trade, in the words used across the site. */
function runText(x: Fact | undefined, liqZero: boolean): { tone: Tone; label: string; sub: string } {
  if (x?.state === "read") {
    const v = x.value as RoundTrip;
    return {
      tone: lossTone(v.lossBps),
      label: "Sold back",
      sub: `lost ${pct(v.lossBps)} of ${eth(v.ethIn)}`,
    };
  }
  if (x?.state === "revert") {
    const v = x.value as RoundTripRevert;
    if (/no tokens arrived/.test(v.reason))
      return {
        tone: "ember",
        label: "No tokens",
        sub: liqZero ? "no liquidity at the current price" : "the buy returned no tokens",
      };
    return { tone: "ember", label: `${cap(v.step)} reverts`, sub: v.reason };
  }
  return {
    tone: "mist",
    label: "Not tested",
    sub: x?.note ?? "not simulated yet",
  };
}

export default async function LaunchPage({ params }: Props) {
  const { id } = await params;
  const [d, status] = await Promise.all([engine<LaunchDetail>(`launch/${id}`), engine<EngineStatus>("status")]);

  if (!d) {
    return (
      <>
        <Nav solid wide />
        <main className="page">
          <section className="wrap offline">
            <h1>Report not available.</h1>
            <p>
              Either the HEXTRACE engine is not running on this computer, or no launch has the id <code className="mono">{id}</code>.
            </p>
            <Link href="/launches" className="btn btn-light">
              Back to live launches
            </Link>
          </section>
        </main>
      </>
    );
  }

  const { launch: row, report: r, previous, history } = d;
  const f: Facts = r?.facts ?? {};
  const decimals = f["token.decimals"]?.state === "read" ? Number(f["token.decimals"].value) : 18;
  const symbol = row.summary?.symbol ?? row.symbol ?? "Unnamed";
  const name = row.summary?.name;
  const quote = quoteName(row.quote);
  const head = status?.indexer.head;
  const bot = status?.telegram.username;
  const isV4 = row.protocol === "uniswap-v4";
  const pool = f["pool.state"]?.state === "read" ? (f["pool.state"].value as { activeLiquidity: string }) : null;
  const liqZero = pool?.activeLiquidity === "0";
  const fee = row.summary?.fee;

  const links = [
    { id: "trade", label: "Test trade" },
    { id: "pool", label: "Pool" },
    { id: "buyers", label: "First buyers" },
    ...(isV4 ? [{ id: "hook", label: "Hook" }] : []),
    { id: "token", label: "Token" },
    { id: "funding", label: "Funding" },
    { id: "history", label: "History" },
  ];

  return (
    <>
      <Nav solid wide />
      <main className="page lp">
        <div className="wrap-wide">
          <nav className="lp-crumbs mono" aria-label="Breadcrumb">
            <Link href="/launches">Live launches</Link>
            <span aria-hidden>/</span>
            <span className="c-faint">{symbol}</span>
          </nav>

          {/* Who this launch is */}
          <header className="lp-head">
            <div className="lp-cover" aria-hidden>
              <Image src={wilderness} alt="" fill sizes="60vw" placeholder="blur" />
            </div>
            <div className="lp-head-main">
              <div className="lp-id">
                <TokenLogo logo={row.summary?.logo} address={row.token} quote={row.quote} size={72} />
                <div className="lp-id-text">
                  <h1>
                    {symbol}
                    <span>/{quote}</span>
                  </h1>
                  <p className="lp-sub">
                    {name && name !== symbol ? <span>{name}</span> : null}
                    <span className="lp-proto">
                      <BrandIcon name="uniswap" size={15} /> {PROTOCOL[row.protocol]}
                    </span>
                    {fee ? <span>{fee.kind === "dynamic" ? "dynamic fee" : `fee ${fee.percent}%`}</span> : null}
                    <span>
                      launched {head ? `${ago(row.block, head)} ago` : ""} at block {row.block.toLocaleString("en-US")}
                    </span>
                  </p>
                </div>
              </div>
              <div className="lp-addrs mono">
                {row.token ? <Addr label="Token" value={row.token} href={etherscan("address", row.token)} /> : null}
                {row.poolId ? (
                  <Addr label="Pool ID" value={row.poolId} />
                ) : row.pool ? (
                  <Addr label="Pool" value={row.pool} href={etherscan("address", row.pool)} />
                ) : null}
                <Addr label="Launch tx" value={row.tx} href={etherscan("tx", row.tx)} />
              </div>
            </div>
            <div className="lp-cta">
              {bot ? (
                <a className="btn btn-gold btn-sm" href={`https://t.me/${bot}?start=${row.id}`} target="_blank" rel="noreferrer">
                  <BrandIcon name="telegram" size={15} /> Watch on Telegram
                </a>
              ) : null}
              {r ? (
                <Link className="btn btn-ghost btn-sm" href={`/launch/${row.id}/card`}>
                  <LogoMark size={15} /> Proof card
                </Link>
              ) : null}
              {row.token ? (
                <div className="lp-cta-row">
                  <a className="btn btn-ghost btn-sm" href={etherscan("address", row.token)} target="_blank" rel="noreferrer">
                    <BrandIcon name="etherscan" size={14} /> Etherscan
                  </a>
                  <a className="btn btn-ghost btn-sm" href={`https://dexscreener.com/ethereum/${row.token}`} target="_blank" rel="noreferrer">
                    Chart ↗
                  </a>
                </div>
              ) : null}
            </div>
          </header>

          {!r ? (
            <section className="lp-sec lp-queued">
              <h2>Reading this launch…</h2>
              <p>The first report appears within a block or two. Reload this page in a moment.</p>
            </section>
          ) : (
            <>
              <Glance f={f} row={row} liqZero={liqZero} isV4={isV4} />

              <div className="lp-body">
                <div className="lp-main">
                  <ReportTabs links={links} />
                  <TradeSection f={f} symbol={symbol} decimals={decimals} logo={row.summary?.logo} token={row.token} liqZero={liqZero} />
                  <PoolSection f={f} isV4={isV4} quote={quote} />
                  <BuyersSection f={f} />
                  {isV4 ? <HookSection f={f} /> : null}
                  <TokenSection f={f} decimals={decimals} symbol={symbol} />
                  <FundingSection f={f} />
                  <section className="lp-sec" id="history">
                    <SecHead
                      icon="history" label="History"
                      title="Report history"
                      lede="Every check reads all the facts again at a newer block. Facts that changed since the previous check are named here."
                    />
                    <ol className="lp-history mono">
                      {history.map((h, i) => (
                        <li key={h.pinBlock + h.createdAt}>
                          <span>
                            Block {h.pinBlock.toLocaleString("en-US")}
                            {i === 0 ? <em className="lp-latest">latest</em> : null}
                          </span>
                          <span className="c-faint">{new Date(h.createdAt).toUTCString().replace(" GMT", " UTC")}</span>
                          <span className="lp-history-tally">
                            <StateDot state="read" /> {h.read} <StateDot state="unknown" /> {h.unknown} <StateDot state="revert" /> {h.revert}
                          </span>
                        </li>
                      ))}
                    </ol>
                    {previous ? <Changes f={f} prev={previous} /> : null}
                  </section>
                </div>

                <aside className="lp-side">
                  <div className="lp-card">
                    <p className="lp-card-k mono">Facts pinned to block</p>
                    <p className="lp-pin mono">{Number(r.pin.number).toLocaleString("en-US")}</p>
                    <p className="lp-pin-meta mono">
                      <a href={etherscan("block", r.pin.number)} target="_blank" rel="noreferrer">
                        {short(r.pin.hash, 10, 8)}
                      </a>
                      <span className="c-faint">{utc(r.pin.timestamp)}</span>
                    </p>
                    {row.tally ? <TallyBar t={row.tally} /> : null}
                    <p className="lp-card-foot mono c-faint">
                      {plural(row.checks, "check")} so far
                      {row.nextCheckBlock && head && row.nextCheckBlock > Number(head)
                        ? ` · next at block ${row.nextCheckBlock.toLocaleString("en-US")}`
                        : ""}
                    </p>
                  </div>

                  <div className="lp-card">
                    <p className="lp-card-k mono">Get told when a fact changes</p>
                    {bot ? (
                      <>
                        <a className="btn btn-gold btn-sm lp-block" href={`https://t.me/${bot}?start=${row.id}`} target="_blank" rel="noreferrer">
                          <BrandIcon name="telegram" size={15} /> Watch on Telegram
                        </a>
                        <p className="lp-alt mono">
                          or send <b>/watch {row.id}</b> to @{bot}
                        </p>
                      </>
                    ) : (
                      <p className="c-faint">Telegram alerts are off on this engine.</p>
                    )}
                  </div>

                  <div className="lp-card lp-note">
                    <p className="lp-card-k mono">Facts, not a verdict</p>
                    <p>
                      A test trade that works shows it worked for one test wallet, at one size and one block. A token can treat other wallets
                      differently. <b>Unknown</b> means a value could not be read; it never means clear.
                    </p>
                    <Link href="/docs#reading-a-report" className="lp-more">
                      How to read a report →
                    </Link>
                  </div>
                </aside>
              </div>
            </>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}

// ---------- pieces ----------

function Addr({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <span className="addr">
      <span className="addr-k">{label}</span>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer">
          {short(value, 6, 4)}
        </a>
      ) : (
        <span>{short(value, 6, 4)}</span>
      )}
      <Copy value={value} label={label.toLowerCase()} />
    </span>
  );
}

function SecHead({ icon, label, title, lede }: { icon: GlyphName; label: string; title: React.ReactNode; lede?: React.ReactNode }) {
  return (
    <header className="lp-sec-head">
      <p className="mono">
        <Kicker icon={icon} label={label} />
      </p>
      <h2>{title}</h2>
      {lede ? <p className="lp-lede">{lede}</p> : null}
    </header>
  );
}

function Src({ f }: { f?: Fact }) {
  return f?.source ? <span className="lp-src mono">via {f.source}</span> : null;
}

/** Five plain answers at the top of the report, each a link to the section that holds the detail. */
function Glance({ f, row, liqZero, isV4 }: { f: Facts; row: LaunchDetail["launch"]; liqZero: boolean; isV4: boolean }) {
  const first = runText(f["sell.n+0"], liqZero);
  const later = f["sell.n+20"]
    ? runText(f["sell.n+20"], liqZero)
    : {
        tone: "mist" as Tone,
        label: "Not run yet",
        sub: "runs 20 blocks after the first test",
      };
  const a = f["sell.n+0"]?.state === "read" ? (f["sell.n+0"].value as RoundTrip).lossBps : null;
  const b = f["sell.n+20"]?.state === "read" ? (f["sell.n+20"].value as RoundTrip).lossBps : null;
  if (a !== null && b !== null && a === b) later.sub = "same loss as the first test";

  const bv = f["buyers.first3"]?.state === "read" ? (f["buyers.first3"].value as Buyers) : null;
  const hook = row.summary?.hook;
  const hookAddr = f["hook.address"]?.state === "read" ? String(f["hook.address"].value ?? "") : "";
  const fund = f["funding.trail"];
  const tv = fund?.state === "read" ? (fund.value as Trail) : null;
  const named = tv?.hops.find((h) => h.label);

  const cards: {
    href: string;
    q: string;
    a: string;
    sub: string;
    tone: Tone;
    brand?: BrandName | null;
  }[] = [
    {
      href: "#trade",
      q: "Test trade, 0.05 ETH",
      a: first.label,
      sub: first.sub,
      tone: first.tone,
    },
    {
      href: "#trade",
      q: "Again, 20 blocks later",
      a: later.label,
      sub: later.sub,
      tone: later.tone,
    },
    bv
      ? {
          href: "#buyers",
          q: "Bought in the first 3 blocks",
          a: pct(bv.totalShareBps),
          sub: `of supply, by ${plural(bv.wallets.length, "wallet")}`,
          tone: bv.totalShareBps >= 2000 ? "gold" : "plain",
        }
      : {
          href: "#buyers",
          q: "Bought in the first 3 blocks",
          a: "Unknown",
          sub: f["buyers.first3"]?.note ?? "not read",
          tone: "mist",
        },
    !isV4
      ? {
          href: "#pool",
          q: "Hooks",
          a: "None",
          sub: `${PROTOCOL[row.protocol]} pools have no hooks`,
          tone: "plain",
        }
      : hook && hookAddr && !ZERO.test(hookAddr)
        ? {
            href: "#hook",
            q: "Hook permissions",
            a: `${hook.set} of 14`,
            sub: hook.returnsDelta ? `${hook.returnsDelta} can change amounts` : "none can change amounts",
            tone: hook.returnsDelta ? "gold" : "plain",
          }
        : {
            href: "#hook",
            q: "Hook permissions",
            a: "No hook",
            sub: "plain Uniswap v4 pool",
            tone: "plain",
          },
    !tv
      ? {
          href: "#funding",
          q: "Creator's ETH came from",
          a: "Unknown",
          sub: fund?.note ?? "not read",
          tone: "mist",
        }
      : named
        ? {
            href: "#funding",
            q: "Creator's ETH came from",
            a: named.label!,
            sub: `named ${named.kind ?? "source"}, ${plural(tv.hops.indexOf(named) + 1, "hop")} back`,
            tone: "plain",
            brand: brandOf(named.label),
          }
        : {
            href: "#funding",
            q: "Creator's ETH came from",
            a: "Unnamed wallets",
            sub: `no named source within ${plural(tv.hops.length, "hop")}`,
            tone: "plain",
          },
  ];

  return (
    <section className="lp-glance" aria-label="At a glance">
      {cards.map((c, i) => (
        <a key={c.q} href={c.href} className={`glance tone-${c.tone}`} style={{ "--i": i } as React.CSSProperties}>
          <span className="glance-q">{c.q}</span>
          <b className="glance-a">
            {c.brand ? <BrandIcon name={c.brand} size={20} /> : <i aria-hidden />}
            {c.a}
          </b>
          <span className="glance-sub">{c.sub}</span>
        </a>
      ))}
    </section>
  );
}

function TallyBar({ t }: { t: { read: number; unknown: number; revert: number } }) {
  const total = Math.max(1, t.read + t.unknown + t.revert);
  const rows = [
    { k: "read", n: t.read, text: "read from the chain" },
    { k: "unknown", n: t.unknown, text: "could not be read" },
    { k: "revert", n: t.revert, text: "call reverted" },
  ] as const;
  return (
    <div className="lp-tally">
      <div className="lp-tally-bar" aria-hidden>
        {rows.map((x) => (x.n ? <i key={x.k} className={`seg-${x.k}`} style={{ flexGrow: x.n / total }} /> : null))}
      </div>
      <ul>
        {rows.map((x) => (
          <li key={x.k}>
            <StateDot state={x.k} />
            <b className="mono">{x.n}</b> {x.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Changes({ f, prev }: { f: Facts; prev: Report }) {
  // A run's block number moves with every check, so it is left out: only a different result counts as a change.
  const norm = (x?: Fact) => JSON.stringify([x?.state, x?.value], (k, v) => (k === "block" ? undefined : v));
  const keys = Object.keys(f).filter((k) => norm(f[k]) !== norm(prev.facts[k]));
  const at = Number(prev.pin.number).toLocaleString("en-US");
  if (!keys.length) return <p className="lp-changed">No fact changed since block {at}.</p>;
  return (
    <div className="lp-changed">
      <p>Changed since block {at}:</p>
      <ul className="lp-chips">
        {keys.map((k) => (
          <li key={k} title={k}>
            {FACT_NAMES[k] ?? k}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- 01 test trade ----------

function TradeSection({
  f,
  symbol,
  decimals,
  logo,
  token,
  liqZero,
}: {
  f: Facts;
  symbol: string;
  decimals: number;
  logo?: string;
  token: string | null;
  liqZero: boolean;
}) {
  const first = f["sell.n+0"];
  const ok = first?.state === "read" ? (first.value as RoundTrip) : null;
  const bad = first?.state === "revert" ? (first.value as RoundTripRevert) : null;
  const noTokens = bad && /no tokens arrived/.test(bad.reason);
  const others = new Map(
    RUNS.flatMap((x) => (f[x.key]?.state === "read" ? (f[x.key]!.value as RoundTrip).otherRecipients : [])).map((o) => [
      `${o.asset}:${o.address}`,
      o,
    ]),
  );

  const title = ok ? (
    <>
      Bought with {eth(ok.ethIn)}, sold straight back for <em className={`c-${lossTone(ok.lossBps)}`}>{eth(ok.ethBack)}</em>
    </>
  ) : noTokens ? (
    <>
      A test buy returned <em className="c-ember">no {symbol}</em>
    </>
  ) : bad ? (
    <>
      The test <em className="c-ember">{bad.step} reverted</em>
    </>
  ) : (
    <>The test trade has not run</>
  );

  const loss = ok ? BigInt(ok.ethIn) - BigInt(ok.ethBack) : 0n;
  const kept = ok ? Math.max(0, 10_000 - ok.lossBps) : 0;

  return (
    <section className="lp-sec" id="trade">
      <SecHead
        icon="trade" label="Test trade"
        title={title}
        lede="A test wallet buys, approves and sells everything back through Uniswap's router, all in one simulation: no signature, no real funds. The same test runs again 5, 10 and 20 blocks later."
      />

      {ok ? (
        <>
          <div className="lp-receipt">
            <div className="rc">
              <span className="rc-k">Test wallet pays</span>
              <b className="mono">
                <BrandIcon name="ethereum" size={18} /> {eth(ok.ethIn)}
              </b>
            </div>
            <Arrow />
            <div className="rc">
              <span className="rc-k">Receives</span>
              <b className="mono">
                <TokenLogo logo={logo} address={token} size={18} /> {units(ok.tokensReceived, decimals, 2)} {symbol}
              </b>
            </div>
            <Arrow />
            <div className="rc">
              <span className="rc-k">Sells it all, gets back</span>
              <b className="mono">
                <BrandIcon name="ethereum" size={18} /> {eth(ok.ethBack)}
              </b>
            </div>
            <div className={`rc rc-result tone-${lossTone(ok.lossBps)}`}>
              <span className="rc-k">Round-trip loss</span>
              <b className="mono">{pct(ok.lossBps)}</b>
              <small className="mono">{eth(loss.toString())}</small>
            </div>
          </div>
          <div className="lp-keep" aria-label={`${pct(kept)} came back, ${pct(ok.lossBps)} was lost`}>
            <div className="lp-keep-bar" aria-hidden>
              <i className="kept" style={{ flexGrow: kept }} />
              <i className={`lost tone-${lossTone(ok.lossBps)}`} style={{ flexGrow: Math.max(ok.lossBps, 40) }} />
            </div>
            <p className="mono">
              <span className="c-sea">{pct(kept)} came back</span>
              <span>{pct(ok.lossBps)} lost to pool fees, price impact and any token tax</span>
            </p>
          </div>
          <p className="lp-small mono c-faint">
            Gas used: buy {Number(ok.buyGas).toLocaleString("en-US")} · sell {Number(ok.sellGas).toLocaleString("en-US")} (not counted in the loss)
          </p>
        </>
      ) : bad ? (
        <div className="lp-receipt lp-receipt-bad">
          <div className="rc">
            <span className="rc-k">Test wallet pays</span>
            <b className="mono">
              <BrandIcon name="ethereum" size={18} /> 0.05 ETH
            </b>
          </div>
          <Arrow />
          <div className="rc rc-fail">
            <span className="rc-k">{noTokens ? "Receives" : `Stopped at the ${bad.step}`}</span>
            <b>{noTokens ? `0 ${symbol}` : "Reverted"}</b>
            <small>
              {noTokens
                ? liqZero
                  ? "The pool has no liquidity at the current price, so the buy filled nothing."
                  : "The buy went through, but no tokens reached the test wallet."
                : `Revert reason: ${bad.reason}`}
            </small>
          </div>
        </div>
      ) : (
        <p className="lp-empty">
          <StateDot state="unknown" /> {first?.note ?? "Not simulated yet."}
        </p>
      )}

      <ol className="lp-runs">
        {RUNS.map((x) => {
          const fx = f[x.key];
          const t = runText(fx, liqZero);
          const block = fx?.state === "read" || fx?.state === "revert" ? (fx.value as { block: string }).block : null;
          return (
            <li key={x.key} className={`run tone-${t.tone}`}>
              <span className="run-dot" aria-hidden />
              <span className="run-when mono">{x.when}</span>
              <b>{fx?.state === "read" ? `${t.label} · ${pct((fx.value as RoundTrip).lossBps)}` : t.label}</b>
              <span className="run-block mono">{block ? `block ${Number(block).toLocaleString("en-US")}` : (fx?.note ?? "waiting")}</span>
            </li>
          );
        })}
      </ol>

      {others.size ? (
        <div className="lp-others">
          <p className="lp-card-k mono">Also received value during the test trade</p>
          <p className="lp-small c-faint">Addresses other than the pool and the test wallet, for example a fee wallet.</p>
          <ul className="mono">
            {[...others.values()].map((o) => (
              <li key={`${o.asset}:${o.address}`}>
                <a href={etherscan("address", o.address)} target="_blank" rel="noreferrer">
                  {short(o.address, 8, 6)}
                </a>
                <span>{o.asset === "ETH" ? eth(o.amount) : `${units(o.amount, decimals, 2)} ${symbol}`}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function Arrow() {
  return (
    <span className="rc-arrow" aria-hidden>
      <svg width="20" height="12" viewBox="0 0 20 12">
        <path d="M1 6h16m-4-4 4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

// ---------- 02 pool ----------

function PoolSection({ f, isV4, quote }: { f: Facts; isV4: boolean; quote: string }) {
  const p = f["pool.state"];
  const v =
    p?.state === "read"
      ? (p.value as {
          activeLiquidity: string;
          quoteReserve?: string;
          lpFeeNow?: number;
        })
      : null;
  const fee = f["pool.fee"];
  const fv = fee?.state === "read" ? (fee.value as { kind: string; percent?: number }) : null;
  const zero = v?.activeLiquidity === "0";
  return (
    <section className="lp-sec" id="pool">
      <SecHead
        icon="pool" label="Pool"
        title={
          !v ? (
            "The pool could not be read"
          ) : zero ? (
            <>
              No liquidity at the <em className="c-ember">current price</em>
            </>
          ) : (
            <>
              Liquidity is <em className="c-sea">in range</em>
            </>
          )
        }
        lede="What the pool can fill at this block. Concentrated liquidity sits in price ranges; only the range around the current price fills a trade right now."
      />
      {!v ? (
        <p className="lp-empty">
          <StateDot state={p?.state ?? "unknown"} /> {p?.note ?? "Not read"}
        </p>
      ) : (
        <div className="lp-tiles">
          <div className={`tile tone-${zero ? "ember" : "sea"}`}>
            <span className="tile-k">Liquidity at the current price</span>
            <b>{zero ? "0" : "In range"}</b>
            <span className="tile-sub">
              {zero ? "A trade only fills from ranges further along the price curve." : "A trade at the current price can fill."}
            </span>
            <span className="tile-raw mono" title="Raw active liquidity (L) from the pool">
              L = {units(v.activeLiquidity, 0)}
            </span>
          </div>
          {v.quoteReserve !== undefined ? (
            <div className={`tile ${BigInt(v.quoteReserve) < 10n ** 12n ? "tone-ember" : ""}`}>
              <span className="tile-k">{quote === "WETH" ? "WETH" : "ETH"} in the pool</span>
              <b className="mono">{eth(v.quoteReserve)}</b>
              <span className="tile-sub">{BigInt(v.quoteReserve) < 10n ** 12n ? "Nearly empty." : "Held by the pool contract at this block."}</span>
            </div>
          ) : null}
          <div className="tile">
            <span className="tile-k">LP fee in force now</span>
            <b className="mono">{v.lpFeeNow !== undefined ? `${(v.lpFeeNow / 10_000).toFixed(2)}%` : "—"}</b>
            <span className="tile-sub">
              {isV4
                ? fv?.kind === "dynamic"
                  ? "Dynamic: the hook can change it, and no cap is visible from the pool key."
                  : fv
                    ? `Fixed at ${fv.percent}% in the pool key.`
                    : "Fee setting not read."
                : "Set when the pool was created."}
            </span>
          </div>
        </div>
      )}
      <Src f={p} />
    </section>
  );
}

// ---------- 03 first buyers ----------

function BuyersSection({ f }: { f: Facts }) {
  const b = f["buyers.first3"];
  const v = b?.state === "read" ? (b.value as Buyers) : null;
  const range = v ? v.blocks.map((x) => Number(x).toLocaleString("en-US")).join(" to ") : "";
  return (
    <section className="lp-sec" id="buyers">
      <SecHead
        icon="buyers" label="First buyers"
        title={
          !v ? (
            "First buyers could not be read"
          ) : v.wallets.length ? (
            <>
              <em className={v.totalShareBps >= 2000 ? "c-gold" : "c-sea"}>{pct(v.totalShareBps)}</em> of supply went to{" "}
              {plural(v.wallets.length, "wallet")} in the first 3 blocks
            </>
          ) : (
            "Nobody bought in the first 3 blocks"
          )
        }
        lede={v ? `Blocks ${range}. Wallets are the senders of the buying transactions, never router addresses.` : undefined}
      />
      {!v ? (
        <p className="lp-empty">
          <StateDot state={b?.state ?? "unknown"} /> {b?.note ?? "Not read"}
        </p>
      ) : v.wallets.length ? (
        <>
          <div className="lp-supply" aria-hidden>
            {v.wallets.slice(0, 40).map((w) => (
              <i key={w.wallet} style={{ flexGrow: Math.max(8, w.shareBps) }} />
            ))}
            <i className="rest" style={{ flexGrow: Math.max(0, 10_000 - v.totalShareBps) }} />
          </div>
          <ol className="lp-buyers mono">
            {v.wallets.slice(0, 12).map((w, i) => (
              <li key={w.wallet}>
                <span className="c-faint">{i + 1}</span>
                <a href={etherscan("address", w.wallet)} target="_blank" rel="noreferrer">
                  {short(w.wallet, 8, 6)}
                </a>
                <span className="c-faint">block +{Number(w.block) - Number(v.blocks[0])}</span>
                <span className="lp-share">
                  <i
                    style={{
                      width: `${Math.min(100, (w.shareBps / Math.max(1, v.wallets[0].shareBps)) * 100)}%`,
                    }}
                  />
                </span>
                <b>{pct(w.shareBps)}</b>
              </li>
            ))}
          </ol>
          {v.wallets.length > 12 ? <p className="lp-small mono c-faint">+ {plural(v.wallets.length - 12, "more wallet")}</p> : null}
        </>
      ) : (
        <p className="lp-empty">No buying transaction reached this pool in blocks {range}.</p>
      )}
    </section>
  );
}

// ---------- 04 hook ----------

function HookSection({ f }: { f: Facts }) {
  const h = f["hook.address"];
  const addr = h?.state === "read" ? String(h.value ?? "") : "";
  const flags = f["hook.flags"];
  const fv = flags?.state === "read" ? (flags.value as { bits: number; set: string[]; returnsDelta: string[] }) : null;
  const code = f["hook.code"];
  const cv = code?.state === "read" ? (code.value as { opcodes: string[]; selectors: string[]; size: number }) : null;
  const has = !!addr && !ZERO.test(addr);
  const set = fv?.set ?? [];
  return (
    <section className="lp-sec" id="hook">
      <SecHead
        icon="hook" label="Hook"
        title={
          has ? (
            <>
              The hook can run at <em className="c-gold">{set.length} of 14</em> moments
              {fv?.returnsDelta.length ? <>, and {fv.returnsDelta.length} of them can change amounts</> : null}
            </>
          ) : (
            "No hook on this pool"
          )
        }
        lede={
          has
            ? "A Uniswap v4 hook is a contract the pool calls at fixed moments. Which moments it may use is written into the last 14 bits of its address, so it cannot change later."
            : "Swaps in this pool run on plain Uniswap v4 logic; no extra contract is called."
        }
      />
      {has ? (
        <>
          <p className="lp-hook-addr mono">
            <span className="c-faint">Hook</span>
            <a href={etherscan("address", addr)} target="_blank" rel="noreferrer">
              {short(addr, 10, 8)}
            </a>
            <Copy value={addr} label="hook address" />
          </p>
          <div className="lp-hook">
            {HOOK_GROUPS.map((g) => (
              <div key={g.title} className="hook-group">
                <p className="hook-title">{g.title}</p>
                <ul>
                  {g.flags.map((x) => {
                    const on = set.includes(x.name);
                    return (
                      <li key={x.name} className={`${on ? "is-on" : ""} ${x.delta ? "is-delta" : ""}`}>
                        <span className="hook-state mono">{on ? "On" : "Off"}</span>
                        <span className="hook-text">
                          {x.text}
                          <small className="mono">{x.name}</small>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
          <dl className="lp-rows">
            <FactRow label="Hook code" f={code}>
              {cv ? (
                <>
                  {cv.size.toLocaleString("en-US")} bytes
                  {cv.opcodes.length ? <Chips items={cv.opcodes} /> : null}
                  {cv.selectors.length ? <Chips items={cv.selectors} /> : null}
                </>
              ) : null}
            </FactRow>
            <FactRow label="Upgradeable" f={f["hook.proxy"]}>
              <ProxyText v={f["hook.proxy"]?.value} />
            </FactRow>
          </dl>
        </>
      ) : null}
    </section>
  );
}

// ---------- 05 token ----------

function FactRow({ label, hint, f, children }: { label: string; hint?: string; f?: Fact; children?: React.ReactNode }) {
  const state = f?.state ?? "unknown";
  return (
    <div className={`lp-row is-${state}`}>
      <dt>
        <StateDot state={state} /> {label}
        {hint ? <small>{hint}</small> : null}
      </dt>
      <dd>
        {state === "read" ? children : <span className={state === "revert" ? "c-ember" : "c-mist"}>{f?.note ?? "Not read"}</span>}
        <Src f={f} />
      </dd>
    </div>
  );
}

function Chips({ items }: { items: string[] }) {
  return (
    <ul className="lp-chips mono">
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  );
}

function ProxyText({ v }: { v: unknown }) {
  const p = (v ?? {}) as Record<string, string>;
  const parts = Object.entries(p);
  return parts.length ? <>Yes, a proxy: {parts.map(([k, a]) => `${k} ${short(a, 8, 6)}`).join(" · ")}</> : <>—</>;
}

function TokenSection({ f, decimals, symbol }: { f: Facts; decimals: number; symbol: string }) {
  const code = f["token.code"];
  const cv =
    code?.state === "read"
      ? (code.value as {
          opcodes: string[];
          selectors: string[];
          size: number;
          minimalProxyTo?: string;
          delegatesTo?: string;
        })
      : null;
  const owner = f["token.owner"];
  const ownerAddr = owner?.state === "read" ? String(owner.value ?? "") : "";
  return (
    <section className="lp-sec" id="token">
      <SecHead
        icon="token" label="Token"
        title="The token contract"
        lede="What the contract itself shows. The function and opcode lists only prove that something is there; a missing entry is not proof that it is absent."
      />
      <dl className="lp-rows">
        <FactRow label="Total supply" f={f["token.totalSupply"]}>
          <span className="mono">
            {units(f["token.totalSupply"]?.value as string, decimals, 2)} {symbol}
          </span>
        </FactRow>
        <FactRow label="Owner" hint="owner()" f={owner}>
          {ownerAddr && ZERO.test(ownerAddr) ? (
            <span className="c-sea">Renounced: the owner is the zero address</span>
          ) : (
            <>
              An owner is set:{" "}
              <a className="mono" href={etherscan("address", ownerAddr)} target="_blank" rel="noreferrer">
                {short(ownerAddr, 8, 6)}
              </a>
            </>
          )}
        </FactRow>
        <FactRow label="Upgradeable" hint="proxy slots" f={f["token.proxy"]}>
          <ProxyText v={f["token.proxy"]?.value} />
        </FactRow>
        {cv?.minimalProxyTo || cv?.delegatesTo ? (
          <FactRow label="Forwards calls to" f={code}>
            <a className="mono" href={etherscan("address", (cv.minimalProxyTo ?? cv.delegatesTo)!)} target="_blank" rel="noreferrer">
              {short(cv.minimalProxyTo ?? cv.delegatesTo, 8, 6)}
            </a>
          </FactRow>
        ) : null}
        <FactRow label="Contract size" f={code}>
          <span className="mono">{cv ? `${cv.size.toLocaleString("en-US")} bytes` : null}</span>
        </FactRow>
        <FactRow label="Watched functions" hint="25 tracked" f={code}>
          {cv ? cv.selectors.length ? <Chips items={cv.selectors} /> : <span className="c-faint">None of the watched functions found</span> : null}
        </FactRow>
        <FactRow label="Watched opcodes" f={code}>
          {cv ? cv.opcodes.length ? <Chips items={cv.opcodes} /> : <span className="c-faint">None of the watched opcodes found</span> : null}
        </FactRow>
      </dl>
    </section>
  );
}

// ---------- 06 funding ----------

function FundingSection({ f }: { f: Facts }) {
  const t = f["funding.trail"];
  const v = t?.state === "read" ? (t.value as Trail) : null;
  // Money flows from the oldest hop to the creator, so the chain is drawn in that order.
  const hops = v ? [...v.hops].reverse() : [];
  const named = v?.hops.find((h) => h.label);
  return (
    <section className="lp-sec" id="funding">
      <SecHead
        icon="funding" label="Funding"
        title={
          !v ? (
            "The funding trail could not be read"
          ) : named ? (
            <>
              The creator&apos;s ETH traces back to <em className="c-gold">{named.label}</em>
            </>
          ) : (
            "The creator's ETH traces back to unnamed wallets"
          )
        }
        lede="We follow the first ETH that reached the token creator, up to three steps back, and stop at an exchange, bridge or mixer we can name. An unnamed wallet stays unnamed."
      />
      {!v ? (
        <p className="lp-empty">
          <StateDot state={t?.state ?? "unknown"} /> {t?.note ?? "Not read"}
        </p>
      ) : (
        <ol className="lp-flow">
          <li className="flow-end mono c-faint">
            {v.stoppedAt ? "Stopped here" : v.reason === "max-hops" ? "Not followed past 3 steps" : "No earlier funding found"}
          </li>
          {hops.map((h, i) =>
            h.fundedBy ? (
              <li key={i} className="flow-step">
                <div className={`flow-node ${h.label ? "is-named" : ""}`}>
                  <span className="flow-icon">{brandOf(h.label) ? <BrandIcon name={brandOf(h.label)!} size={18} /> : h.label ? "◆" : "?"}</span>
                  <span>
                    <b>{h.label ?? "Unnamed wallet"}</b>
                    <a className="mono" href={etherscan("address", h.fundedBy)} target="_blank" rel="noreferrer">
                      {short(h.fundedBy, 6, 4)}
                    </a>
                  </span>
                </div>
                <span className="flow-arrow mono">
                  {h.value ? eth(h.value) : "sent ETH"}
                  <Arrow />
                </span>
              </li>
            ) : (
              <li key={i} className="flow-step">
                <span className="flow-gap mono c-faint">no incoming ETH found for {short(h.address)}</span>
              </li>
            ),
          )}
          <li className="flow-step">
            <div className="flow-node is-creator">
              <span className="flow-icon">C</span>
              <span>
                <b>Token creator</b>
                <a className="mono" href={etherscan("address", v.creator)} target="_blank" rel="noreferrer">
                  {short(v.creator, 6, 4)}
                </a>
              </span>
            </div>
          </li>
        </ol>
      )}
      <Src f={t} />
    </section>
  );
}
