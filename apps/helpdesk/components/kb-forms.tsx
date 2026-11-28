"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { articleFeedbackAction, deleteArticleAction, saveArticleAction, suggestForFormAction } from "@/app/actions.ts";


export function ArticleForm({ categories, article }: {
  categories: string[];
  article?: { id: string; title: string; category: string; body: string; published: boolean };
}) {
  const [state, action] = useActionState(saveArticleAction, undefined);
  const v = state?.error
    ? state.values ?? {}
    : { title: article?.title ?? "", category: article?.category ?? "", body: article?.body ?? "", published: article?.published ? "on" : "" };
  return (
    <form action={action} className="card card-pad stack" style={{ maxWidth: 820 }}
      key={state?.error ? `err:${state.error}:${JSON.stringify(v)}` : article?.id ?? "new"}>
      {article && <input type="hidden" name="id" value={article.id} />}
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <label className="field"><span className="label">Title</span>
        <input className="input" name="title" required maxLength={140} defaultValue={v.title} placeholder="e.g. Reset your password" /></label>
      <label className="field"><span className="label">Category</span>
        <input className="input" name="category" maxLength={40} list="kb-categories" defaultValue={v.category} placeholder="e.g. Billing" />
        <datalist id="kb-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist></label>
      <label className="field"><span className="label">Article text</span>
        <textarea className="textarea" name="body" required rows={14} maxLength={20000} defaultValue={v.body}
          placeholder={"Start with the answer, then the steps:\n\n1. Go to Settings…\n2. …"} /></label>
      <label className="row" style={{ gap: 8, fontSize: 14 }}>
        <input type="checkbox" name="published" defaultChecked={v.published === "on"} />
        <span>Published — shown in the public help centre and suggested to customers</span>
      </label>
      <p className="faint">Plain text. Blank lines start a new paragraph; lines starting with “1.” or “-” show as lists.</p>
      <div><SubmitButton pending="Saving…">Save article</SubmitButton></div>
    </form>
  );
}

export function DeleteArticleButton({ id, title }: { id: string; title: string }) {
  return (
    <form action={deleteArticleAction} onSubmit={(e) => { if (!confirm(`Delete “${title}”? Links to it will stop working.`)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <button className="btn btn-danger" aria-label="Delete article"><Icon name="trash" size={16} /> Delete</button>
    </form>
  );
}

/** Public support form: shows help articles that fit what the customer is typing. */
export function FormSuggestions({ ws, formId }: { ws: string; formId: string }) {
  const [list, setList] = useState<{ slug: string; title: string; category: string }[]>([]);
  const last = useRef("");
  useEffect(() => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    const run = () => {
      const fd = new FormData(form);
      const text = `${fd.get("subject") ?? ""} ${fd.get("body") ?? ""}`.trim();
      if (text === last.current) return;
      last.current = text;
      if (text.length < 4) { setList([]); return; }
      suggestForFormAction(ws, text).then((r) => alive && last.current === text && setList(r)).catch(() => {});
    };
    const onInput = () => { clearTimeout(timer); timer = setTimeout(run, 450); };
    form.addEventListener("input", onInput);
    return () => { alive = false; clearTimeout(timer); form.removeEventListener("input", onInput); };
  }, [ws, formId]);
  if (list.length === 0) return null;
  return (
    <section className="kb-suggest" aria-label="Suggested help articles" aria-live="polite">
      <p className="label"><Icon name="sparkles" size={14} /> These articles may answer your question</p>
      <ul>
        {list.map((a) => (
          <li key={a.slug}>
            <a href={`/help/${ws}/articles/${a.slug}`} target="_blank" rel="noopener">{a.title}</a>
            <span className="faint"> · {a.category}</span>
          </li>
        ))}
      </ul>
      <p className="faint" style={{ fontSize: 12.5 }}>Still need help? Send your request below — it opens a ticket with our team.</p>
    </section>
  );
}

export function HelpfulVote({ ws, slug }: { ws: string; slug: string }) {
  const [done, setDone] = useState<null | boolean>(null);
  if (done !== null)
    return <p className="badge badge-ok" role="status"><Icon name="check" size={12} /> Thanks for the feedback</p>;
  const vote = (yes: boolean) => { setDone(yes); articleFeedbackAction(ws, slug, yes).catch(() => {}); };
  return (
    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
      <span className="muted">Was this article helpful?</span>
      <button type="button" className="btn btn-sm" onClick={() => vote(true)}>Yes</button>
      <button type="button" className="btn btn-sm" onClick={() => vote(false)}>No</button>
    </div>
  );
}
