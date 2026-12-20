import { Reveal, Words } from "./Motion";

const ROWS = [
  {
    state: "Running",
    tone: "sea",
    items: ["Block-log launch detector", "Hook reader · 14 flags + fee", "Multi-block sell simulation", "Live launch reports", "Funding trail · 3 hops", "Telegram watch bot"],
  },
  {
    state: "Next",
    tone: "gold",
    items: ["Public hosting", "Founder proof cards", "Re-run in your browser"],
  },
  {
    state: "Later",
    tone: "mist",
    items: ["CCA auction lab", "Pay-per-call API", "On-chain observation registry", "Launch tool, after an audit"],
  },
];

export function Status() {
  return (
    <section className="status section" id="status">
      <div className="wrap">
        <header className="sec-head">
          <p className="eyebrow mono">
            <span aria-hidden>◆</span> Status
          </p>
          <Words text={"Where HEXTRACE *stands*."} />
          <Reveal as="p" className="sec-lede" delay={120}>
            HEXTRACE is in development. The engine runs and writes real reports; this page still shows sample data. The list below
            changes as each part ships, and nothing moves to the top row before it works.
          </Reveal>
        </header>

        <Reveal className="status-box" delay={160}>
          {ROWS.map((r) => (
            <div className="status-row" key={r.state}>
              <p className={`status-state mono c-${r.tone}`}>
                <i aria-hidden /> {r.state.toUpperCase()}
              </p>
              <ul>
                {r.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
