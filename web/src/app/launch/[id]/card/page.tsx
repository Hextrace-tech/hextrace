import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { Footer } from "@/components/Closing";
import { Nav } from "@/components/Nav";
import { ShareCard } from "@/components/ShareCard";
import { type LaunchDetail, engine, units } from "@/lib/engine";
import { proofOf } from "@/lib/proof";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const d = await engine<LaunchDetail>(`launch/${id}`);
  const sym = d?.launch.summary?.symbol ?? d?.launch.symbol;
  const title = sym ? `${sym} · proof card · HEXTRACE` : "Proof card · HEXTRACE";
  const description = "Six readings of a launch on Ethereum, pinned to the block they were read at. Facts, not a verdict.";
  const image = { url: `/launch/${id}/card.png`, width: 1200, height: 630 };
  return { title, description, openGraph: { title, description, images: [image] }, twitter: { card: "summary_large_image", title, description, images: [image.url] } };
}

/** The address people will open: the host this page was asked on (localhost now, the real domain on the server). */
async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:4600";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.|192\.168\.)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

export default async function CardPage({ params }: Props) {
  const { id } = await params;
  const d = await engine<LaunchDetail>(`launch/${id}`);
  const p = d ? proofOf(d) : null;

  if (!p) {
    return (
      <>
        <Nav solid wide />
        <main className="page">
          <section className="wrap offline">
            <h1>No card yet.</h1>
            <p>{d ? "This launch has no report yet. The first one appears within a block or two." : "The HEXTRACE engine is not running, or no launch has this id."}</p>
            <Link href={d ? `/launch/${id}` : "/launches"} className="btn btn-light">
              {d ? "Back to the report" : "Back to live launches"}
            </Link>
          </section>
        </main>
      </>
    );
  }

  const url = `${await origin()}/launch/${id}/card`;
  const image = `/launch/${id}/card.png`;
  const alt = `${p.symbol} on ${p.protocol}, read at block ${units(p.pin.block, 0)}. ${p.rows.map((r) => `${r.k}: ${r.v}, ${r.sub}.`).join(" ")}`;

  return (
    <>
      <Nav solid wide />
      <main className="page lp">
        <div className="wrap-wide">
          <nav className="lp-crumbs mono" aria-label="Breadcrumb">
            <Link href="/launches">Live launches</Link>
            <span aria-hidden>/</span>
            <Link href={`/launch/${id}`}>{p.symbol}</Link>
            <span aria-hidden>/</span>
            <span className="c-faint">Proof card</span>
          </nav>

          <header className="pcp-head">
            <p className="eyebrow mono">
              <span aria-hidden>◆</span> Proof card · {p.symbol}
            </p>
            <h1 className="page-title">
              Six readings, <em>one block.</em>
            </h1>
            <p className="sec-lede">
              The card is the latest HEXTRACE report on {p.symbol}, cut to six readings and pinned to the block they were read at. Post the link: on X and
              Telegram its preview is this card, and anyone who opens it can go on to the full report.
            </p>
          </header>

          <div className="pcp-body">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="pcp-img" src={image} alt={alt} width={1200} height={630} />

            <aside className="pcp-side">
              <div className="lp-card">
                <ShareCard url={url} image={image} text={`${p.symbol} on ${p.protocol}: six readings from HEXTRACE, pinned to block ${units(p.pin.block, 0)}.`} />
              </div>
              <div className="lp-card pcp-note">
                <p className="lp-card-k">What the card is</p>
                <p>
                  Readings, not a verdict. Every number comes from Ethereum at block <b className="mono">{units(p.pin.block, 0)}</b> ({p.pin.time}); the test
                  trades ran on a copy of that block and were never sent.
                </p>
                <p>
                  When HEXTRACE reads the launch again, the card follows the newest reading. Each reading keeps its block number, so anyone can ask the
                  chain the same question.
                </p>
                <Link href={`/launch/${id}`} className="pcp-more">
                  Open the full report →
                </Link>
              </div>
            </aside>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
