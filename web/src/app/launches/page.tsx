import type { Metadata } from "next";
import { LiveFeed } from "@/components/LiveFeed";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Closing";
import { type EngineStatus, type LaunchRow, engine } from "@/lib/engine";

export const metadata: Metadata = { title: "Live launches · HEXTRACE" };

export default async function LaunchesPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter } = await searchParams;
  const [list, status] = await Promise.all([
    engine<{
      launches: LaunchRow[];
      head: string | null;
      recent: { hour: { all: number; tokens: number }; day: { all: number; tokens: number } } | null;
    }>("launches?limit=150"),
    engine<EngineStatus>("status"),
  ]);

  return (
    <>
      <Nav solid wide />
      <main className="page live-page">
        <section className="page-head wrap-wide">
          <p className="eyebrow mono">
            <span aria-hidden>◆</span> Live on Ethereum mainnet
          </p>
          <h1 className="page-title">
            Every new pool, <em>as it lands.</em>
          </h1>
          <p className="sec-lede">
            Every new Uniswap pool on Ethereum, tested within a block or two: a simulated buy and sell, who bought first, and what its hook
            can do. Click a row for the full report.
          </p>
          {status ? (
            <p className="head-meta mono">
              <span>{status.counts.launches.toLocaleString("en-US")} launches stored</span>
              <span>{status.counts.reports.toLocaleString("en-US")} reports written</span>
              <span>Funding trail {status.etherscan ? "on" : "off"}</span>
              <span>{status.telegram.enabled ? `Alerts via @${status.telegram.username}` : "Telegram off"}</span>
            </p>
          ) : null}
        </section>

        <section className="wrap-wide">
          {list ? (
            <LiveFeed initial={list.launches} initialHead={list.head} initialRecent={list.recent} initialFilter={filter} />
          ) : (
            <div className="offline">
              <h2>The HEXTRACE engine is not running.</h2>
              <p>
                Start it on this computer with <code className="mono">npm run serve</code> in <code className="mono">apps/hextrace/engine</code>, then
                reload this page.
              </p>
            </div>
          )}
        </section>
      </main>
      <Footer />
    </>
  );
}
