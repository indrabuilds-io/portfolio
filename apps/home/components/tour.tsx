"use client";

import { useEffect, useRef, useState } from "react";

type Item = { slug: string; name: string; signature: string; steps: string[]; demo: string };

/**
 * Product tour (UI/UX plan, homepage section 04): pick a flagship, see its real screen and its workflow in steps.
 * Proper tabs: arrow keys move between them, only the chosen panel is shown.
 */
export function ProductTour({ items }: { items: Item[] }) {
  const [at, setAt] = useState(0);
  // Autoplay (owner request): the next product every 2 s while the tour is on screen; pauses while the pointer or
  // keyboard focus is inside it, and never runs for people who ask for reduced motion.
  const box = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setSeen(!!e?.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (paused || !seen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setAt((a) => (a + 1) % items.length), 2000);
    return () => clearTimeout(t);
  }, [at, paused, seen, items.length]);
  const key = (e: React.KeyboardEvent, i: number) => {
    const n = e.key === "ArrowRight" ? (i + 1) % items.length : e.key === "ArrowLeft" ? (i - 1 + items.length) % items.length : -1;
    if (n < 0) return;
    e.preventDefault();
    setAt(n);
    document.getElementById(`tour-tab-${n}`)?.focus();
  };
  return (
    <div className="tour" ref={box} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false); }}>
      <div role="tablist" aria-label="Choose a product" className="tour-tabs">
        {items.map((it, i) => (
          <button key={it.slug} id={`tour-tab-${i}`} role="tab" type="button" aria-selected={i === at} aria-controls="tour-panel"
            tabIndex={i === at ? 0 : -1} className="tour-tab" onClick={() => setAt(i)} onKeyDown={(e) => key(e, i)}>
            {it.name}
          </button>
        ))}
      </div>
      {/* All four panels share one grid cell, so the box always has the tallest one's height and the page never jumps
          when the tour moves on by itself. Only the chosen one is visible and reachable; the others are inert. */}
      <div className="tour-stage">
      {items.map((it, n) => {
        const on = n === at;
        const i = it.signature.indexOf(": ");
        return (
          <div key={`${it.slug}-${on ? "on" : "off"}`} id={on ? "tour-panel" : undefined} role={on ? "tabpanel" : undefined}
            aria-labelledby={on ? `tour-tab-${at}` : undefined} aria-hidden={on ? undefined : true} inert={!on}
            className={`tour-panel card${on ? "" : " tour-ghost"}`}>
            <div className="tour-steps">
              {i > 0
                ? <p className="tour-sig"><span className="tour-sig-name">{it.signature.slice(0, i)}</span><span className="tour-sig-text">{it.signature.slice(i + 2)}</span></p>
                : <p className="tour-sig">{it.signature}</p>}
              <ol>
                {it.steps.map((st, k) => <li key={st} style={{ animationDelay: `${k * 70}ms` }}><span className="tour-n">{k + 1}</span>{st}</li>)}
              </ol>
              <a href={it.demo} className="btn btn-primary">Try {it.name} live</a>
            </div>
            <div className="tour-shot">
              <div className="tour-win">
                <div className="tour-win-bar" aria-hidden="true"><i /><i /><i /><span>{it.name}</span></div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/${it.slug}.png`} alt={`${it.name} screen`} width={1440} height={900} loading={on ? undefined : "lazy"} />
              </div>
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}
