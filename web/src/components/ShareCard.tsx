"use client";

import { useState } from "react";
import { BrandIcon } from "./Brand";

/** The share panel next to a proof card: the link, the two places people post it, and the image itself. */
export function ShareCard({ url, text, image }: { url: string; text: string; image: string }) {
  const [copied, setCopied] = useState(false);
  const enc = encodeURIComponent;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // The clipboard can be blocked (http on a phone, for example); the link stays selectable in the field.
    }
  }
  return (
    <div className="pcs">
      <label className="pcs-link">
        <span className="lp-card-k">Link to this card</span>
        <span className="pcs-field">
          <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="mono" aria-label="Link to this card" />
          <button type="button" className="btn btn-gold btn-sm" onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </button>
        </span>
      </label>
      <div className="pcs-btns">
        <a className="btn btn-ghost btn-sm" href={`https://x.com/intent/post?text=${enc(text)}&url=${enc(url)}`} target="_blank" rel="noreferrer">
          <XMark /> Post on X
        </a>
        <a className="btn btn-ghost btn-sm" href={`https://t.me/share/url?url=${enc(url)}&text=${enc(text)}`} target="_blank" rel="noreferrer">
          <BrandIcon name="telegram" size={15} /> Send on Telegram
        </a>
        <a className="btn btn-ghost btn-sm" href={`${image}?download=1`} download>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <path d="M7 1.5v8M3.5 6 7 9.5 10.5 6M2 12.5h10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Download image
        </a>
      </div>
    </div>
  );
}

/** X's mark, drawn as a plain glyph in the text colour. */
function XMark() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden>
      <path fill="currentColor" d="M18.9 1.2h3.7l-8 9.2L24 22.8h-7.4l-5.8-7.6-6.6 7.6H.5l8.6-9.8L0 1.2h7.6l5.2 6.9 6.1-6.9Zm-1.3 19.4h2L6.5 3.3H4.3l13.3 17.3Z" />
    </svg>
  );
}
