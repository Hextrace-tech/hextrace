"use client";

import { useEffect, useState } from "react";

export type DocsLink = { id: string; label: string; sub?: { id: string; label: string }[] };

/** Sticky table of contents that highlights the section being read. */
export function DocsNav({ links }: { links: DocsLink[] }) {
  const [active, setActive] = useState(links[0]?.id);

  useEffect(() => {
    // In document order, so a sub-heading wins over the section that contains it.
    const ids = links.flatMap((l) => [l.id, ...(l.sub?.map((s) => s.id) ?? [])]);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      timer = undefined;
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 130) current = id;
      }
      setActive(current);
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
    <nav className="docs-nav" aria-label="Docs contents">
      <p className="mono c-faint">On this page</p>
      <ol>
        {links.map((l) => {
          const inside = l.id === active || l.sub?.some((s) => s.id === active);
          return (
            <li key={l.id} className={inside ? "is-in" : ""}>
              <a href={`#${l.id}`} className={l.id === active ? "is-on" : ""}>
                {l.label}
              </a>
              {l.sub ? (
                <ol>
                  {l.sub.map((s) => (
                    <li key={s.id}>
                      <a href={`#${s.id}`} className={s.id === active ? "is-on" : ""}>
                        {s.label}
                      </a>
                    </li>
                  ))}
                </ol>
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
