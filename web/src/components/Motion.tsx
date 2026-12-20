"use client";

import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react";

const reduced = () => typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Calls back once when the element first scrolls into view (or at once for reduced motion). */
export function useInView<T extends Element>(margin = "0px 0px -12% 0px") {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced()) {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [margin]);
  return [ref, seen] as const;
}

/** Fades and lifts its children in when it enters the viewport. `delay` is in ms, for staggering siblings. */
export function Reveal({
  children,
  as: Tag = "div",
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  as?: ElementType;
  delay?: number;
  className?: string;
}) {
  const [ref, seen] = useInView<HTMLElement>();
  return (
    <Tag ref={ref} className={`reveal ${seen ? "is-in" : ""} ${className}`} style={{ "--d": `${delay}ms` } as React.CSSProperties}>
      {children}
    </Tag>
  );
}

/**
 * A heading whose words rise in one after another. Wrap a word in *asterisks* to set it in the italic accent.
 * The spaces stay outside the animated spans so the line breaks exactly as plain text would.
 */
export function Words({ text, as: Tag = "h2", className = "" }: { text: string; as?: ElementType; className?: string }) {
  const [ref, seen] = useInView<HTMLElement>();
  const lines = text.split("\n");
  let i = 0;
  return (
    <Tag ref={ref} className={`words ${seen ? "is-in" : ""} ${className}`} aria-label={text.replace(/\*/g, "")}>
      {lines.map((line, li) => (
        <span className="words-line" key={li} aria-hidden>
          {parseLine(line).map((t, wi, arr) => {
            const n = i++;
            return (
              <span key={wi}>
                <span className={`word ${t.accent ? "accent" : ""}`} style={{ "--i": n } as React.CSSProperties}>
                  {t.word}
                  {t.tail ? <span className="word-tail">{t.tail}</span> : null}
                </span>
                {wi < arr.length - 1 ? " " : null}
              </span>
            );
          })}
        </span>
      ))}
    </Tag>
  );
}

/** Splits a line into words, marking the ones inside *…* (which may span several words) as accent. */
function parseLine(line: string) {
  const out: { word: string; accent: boolean; tail: string }[] = [];
  let open = false;
  for (const raw of line.split(" ")) {
    let w = raw;
    let accent = open;
    if (w.startsWith("*")) {
      w = w.slice(1);
      accent = true;
      open = true;
    }
    let tail = "";
    const close = /\*([.,!?;:]*)$/.exec(w);
    if (close) {
      tail = close[1];
      w = w.slice(0, close.index);
      open = false;
    }
    out.push({ word: w, accent, tail });
  }
  return out;
}

const HEX = "0123456789abcdef";

/** Text that starts as random hex and resolves to its real value, left to right, once it is on screen. */
export function Scramble({ text, className = "", duration = 900 }: { text: string; className?: string; duration?: number }) {
  const [ref, seen] = useInView<HTMLSpanElement>();
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (!seen || reduced()) {
      setShown(text);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const fixed = Math.floor(p * text.length);
      let out = "";
      for (let k = 0; k < text.length; k++) {
        const c = text[k];
        out += k < fixed || !/[0-9a-fA-F]/.test(c) ? c : HEX[(Math.random() * 16) | 0];
      }
      setShown(out);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seen, text, duration]);
  return (
    <span ref={ref} className={`mono ${className}`} aria-label={text}>
      <span aria-hidden>{shown}</span>
    </span>
  );
}

/** Counts up to `to` once visible. Keeps the final width stable by using tabular figures in CSS. */
export function CountUp({
  to,
  decimals = 0,
  duration = 1400,
  className = "",
  suffix = "",
}: {
  to: number;
  decimals?: number;
  duration?: number;
  className?: string;
  suffix?: string;
}) {
  const [ref, seen] = useInView<HTMLSpanElement>();
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!seen) return;
    if (reduced()) {
      setV(to);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      setV(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seen, to, duration]);
  const text = v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (
    <span ref={ref} className={`tnum ${className}`}>
      {text}
      {suffix}
    </span>
  );
}
