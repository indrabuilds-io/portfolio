"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { rateAiAction } from "@/app/account-actions.ts";
import { askAction } from "@/app/actions.ts";
import type { Answer } from "@/lib/ask.ts";

type Turn = { q: string; a?: Answer; failed?: boolean };

/** Short, stable id for a question (FNV-1a), so a rating refers to it without storing the question text. */
function questionRef(q: string) {
  let h = 0x811c9dc5;
  for (const ch of q.trim().toLowerCase()) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  return `q-${h.toString(16)}`;
}

export function AskChat({ suggestions, aiOn, initial = "" }: { suggestions: string[]; aiOn: boolean; initial?: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const asked = useRef(false); // a question handed over from the dashboard is asked once (also under React strict mode)
  const [text, setText] = useState("");
  const [busy, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  useEffect(() => {
    if (initial && !asked.current) { asked.current = true; ask(initial); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function ask(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setText("");
    setTurns((t) => [...t, { q: question }]);
    start(async () => {
      try {
        const a = await askAction(question);
        setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, a } : x)));
      } catch {
        setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, failed: true } : x)));
      }
    });
  }

  return (
    <div className="chat">
      {turns.length === 0 && (
        <div className="card card-pad stack" style={{ gap: 14 }}>
          <div className="row" style={{ gap: 12 }}>
            <span className="feature-icon"><Icon name="sparkles" size={22} /></span>
            <div>
              <h2 style={{ fontSize: 18 }}>Ask anything about your documents</h2>
              <p className="faint">
                {aiOn ? "Claude writes the answer and cites the pages it used." : "Answers come straight from your documents, with the page they are on."}
              </p>
            </div>
          </div>
          <div className="suggest">
            {suggestions.map((s) => (
              <button key={s} type="button" className="btn btn-sm" onClick={() => ask(s)}>{s}</button>
            ))}
          </div>
        </div>
      )}

      {turns.map((t, i) => (
        <div key={i} className="stack" style={{ gap: 10 }}>
          <p className="bubble-q">{t.q}</p>
          <div className="card bubble-a" aria-live="polite">
            {t.failed ? (
              <p className="form-error">Something went wrong. Please try again.</p>
            ) : !t.a ? (
              <p className="muted row"><Icon name="search" size={16} /> Reading your documents…</p>
            ) : (
              <>
                <div className="row" style={{ gap: 8 }}>
                  <span className={`badge ${t.a.mode === "ai" ? "badge-accent" : "badge-info"}`}>
                    <Icon name={t.a.mode === "ai" ? "sparkles" : "file"} size={13} />
                    {t.a.mode === "ai" ? "AI answer" : "From your documents"}
                  </span>
                </div>
                <p className="answer-text">{t.a.text}</p>
                {t.a.unverified && (
                  <p className="badge badge-warn" style={{ justifySelf: "start" }}>Not verified: this answer cites no source. Check the passages below.</p>
                )}
                {t.a.note && <p className="faint">{t.a.note}</p>}
                <AiRating feature="ask_answer" refId={questionRef(t.q)} source={t.a.mode === "ai" ? "ai" : "built-in"} action={rateAiAction} label="Did this answer help?" />
                {t.a.sources.length > 0 && (
                  <div className="stack" style={{ gap: 8 }}>
                    <span className="label">Sources</span>
                    {t.a.sources.slice(0, 3).map((s) => (
                      <Link key={`${s.documentId}-${s.n}`} href={`/app/doc/${s.documentId}?tab=text`} className="source">
                        <span className="row between">
                          <strong>[{s.n}] {s.title}</strong>
                          <span className="faint">page {s.page}</span>
                        </span>
                        {/* The quote is one whole sentence: show all of it (a 2-line clamp cut it mid-sentence). */}
                        <span className="muted" style={s.quote ? undefined : { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                          “{s.quote ?? s.body}”
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ))}
      <div ref={end} />

      <form
        className="card ask-bar"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <input
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. How many vacation days do we get?"
          aria-label="Your question"
          maxLength={500}
        />
        <button className="btn btn-primary" disabled={busy || !text.trim()}>
          Ask <Icon name="arrowRight" size={16} />
        </button>
      </form>
    </div>
  );
}
