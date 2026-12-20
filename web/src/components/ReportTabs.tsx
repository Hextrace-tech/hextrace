"use client";

import { useEffect, useRef, useState } from "react";

/** Sticky section tabs for a launch report. The tab of the section being read is highlighted. */
export function ReportTabs({ links }: { links: { id: string; label: string }[] }) {
  const [active, setActive] = useState(links[0]?.id);
  const [stuck, setStuck] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      timer = undefined;
      let current = links[0]?.id;
      for (const l of links) {
        const el = document.getElementById(l.id);
        if (el && el.getBoundingClientRect().top <= 170) current = l.id;
      }
      setActive(current);
      const el = wrap.current;
      if (el) setStuck(el.getBoundingClientRect().top <= parseFloat(getComputedStyle(el).top) + 1);
    };
    // A short timer rather than requestAnimationFrame, so it also updates in background tabs.
    const onScroll = () => {
      if (!timer) timer = setTimeout(measure, 60);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (timer) clearTimeout(timer);
    };
  }, [links]);

  return (
    <div className={`lp-tabs-wrap ${stuck ? "is-stuck" : ""}`} ref={wrap}>
      <nav className="lp-tabs" aria-label="Report sections">
        {links.map((l) => (
          <a key={l.id} href={`#${l.id}`} className={l.id === active ? "is-on" : ""} aria-current={l.id === active ? "location" : undefined}>
            {l.label}
          </a>
        ))}
      </nav>
    </div>
  );
}
