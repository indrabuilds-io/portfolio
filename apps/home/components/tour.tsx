"use client";

import { useState } from "react";

type Item = { slug: string; name: string; signature: string; steps: string[]; demo: string };

/**
 * Product tour (UI/UX plan, homepage section 04): pick a flagship, see its real screen and its workflow in steps.
 * Proper tabs: arrow keys move between them, only the chosen panel is shown.
 */
export function ProductTour({ items }: { items: Item[] }) {
  const [at, setAt] = useState(0);
  const cur = items[at]!;
  const key = (e: React.KeyboardEvent, i: number) => {
    const n = e.key === "ArrowRight" ? (i + 1) % items.length : e.key === "ArrowLeft" ? (i - 1 + items.length) % items.length : -1;
    if (n < 0) return;
    e.preventDefault();
    setAt(n);
    document.getElementById(`tour-tab-${n}`)?.focus();
  };
  return (
    <div className="tour">
      <div role="tablist" aria-label="Choose a product" className="tour-tabs">
        {items.map((it, i) => (
          <button key={it.slug} id={`tour-tab-${i}`} role="tab" type="button" aria-selected={i === at} aria-controls="tour-panel"
            tabIndex={i === at ? 0 : -1} className="tour-tab" onClick={() => setAt(i)} onKeyDown={(e) => key(e, i)}>
            {it.name}
          </button>
        ))}
      </div>
      <div id="tour-panel" role="tabpanel" aria-labelledby={`tour-tab-${at}`} className="tour-panel card" key={cur.slug}>
        <div className="tour-steps">
          <p className="tour-sig">{cur.signature}</p>
          <ol>
            {cur.steps.map((s, i) => <li key={s} style={{ animationDelay: `${i * 70}ms` }}><span className="tour-n">{i + 1}</span>{s}</li>)}
          </ol>
          <a href={cur.demo} className="btn btn-primary">Try {cur.name} live</a>
        </div>
        <div className="tour-shot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/${cur.slug}.png`} alt={`${cur.name} screen`} width={1440} height={900} />
        </div>
      </div>
    </div>
  );
}
