"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

export type ToastInput = { title: string; body?: ReactNode; link?: { href: string; label: string }; tone?: "ok" | "fail" };
type Item = ToastInput & { id: number; leaving?: boolean };

const Ctx = createContext<(t: ToastInput) => void>(() => {});

/** Shows a short message in the corner, e.g. "Bid placed". */
export const useToast = () => useContext(Ctx);

const LIFE = 7000;
const EXIT = 220;

/**
 * Toasts rise in from the bottom and leave the same way, so their direction always means the same thing.
 * At most three at once; each stays 7 s, longer while the pointer rests on it, and can be closed.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Item[]>([]);
  const next = useRef(1);

  const close = useCallback((id: number) => {
    setList((l) => l.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), EXIT);
  }, []);
  const push = useCallback((t: ToastInput) => {
    const id = next.current++;
    setList((l) => [...l.slice(-2), { ...t, id }]);
  }, []);

  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="hx-toasts" role="status" aria-live="polite">
        {list.map((t) => (
          <Toast key={t.id} t={t} onClose={close} />
        ))}
      </div>
    </Ctx.Provider>
  );
}

function Toast({ t, onClose }: { t: Item; onClose: (id: number) => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held || t.leaving) return;
    const timer = setTimeout(() => onClose(t.id), LIFE);
    return () => clearTimeout(timer);
  }, [held, t.leaving, t.id, onClose]);

  return (
    <div className="hx-toast" data-tone={t.tone ?? "ok"} data-leaving={t.leaving || undefined} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}>
      <i aria-hidden="true" />
      <div>
        <b>{t.title}</b>
        {t.body && <p>{t.body}</p>}
        {t.link && (
          <a href={t.link.href} target="_blank" rel="noopener noreferrer">
            {t.link.label}
          </a>
        )}
      </div>
      <button type="button" aria-label="Close" onClick={() => onClose(t.id)}>
        ×
      </button>
    </div>
  );
}
