"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { rateAiAction } from "@/app/account-actions.ts";
import {
  customerReplyAction,
  updateCustomerAction,
  draftReplyAction,
  newTicketAction,
  replyAction,
  saveReplyAction,
  submitTicketAction,
  updateTicketAction,
} from "@/app/actions.ts";
import { CATEGORIES, CATEGORY_LABEL } from "@/lib/insight-rules.ts";
import type { Template } from "@/lib/settings.ts";

type Saved = { id: string; title: string; body: string };
type St = { error?: string; values?: Record<string, string> } | undefined;
const errKey = (s: St) => (s?.error ? `err:${s.error}:${JSON.stringify(s.values ?? {})}` : "form");

/** Reply / internal note box with saved replies. */
type Art = { title: string; url: string };
export function Composer({ number, customer, saved, articles = [] }: { number: number; customer: string; saved: Saved[]; articles?: Art[] }) {
  const [state, action] = useActionState(replyAction, undefined);
  const [kind, setKind] = useState<"reply" | "note">("reply");
  const box = useRef<HTMLTextAreaElement>(null);
  const first = customer.split(" ")[0] ?? customer;
  const [drafting, startDraft] = useTransition();
  const [draftInfo, setDraftInfo] = useState<{ source: string; why: string; note?: string } | { error: string } | null>(null);

  function draft() {
    startDraft(async () => {
      const r = await draftReplyAction(number).catch(() => ({ error: "Could not draft a reply. Please try again." }));
      if ("text" in r && box.current) {
        box.current.value = r.text;
        box.current.focus();
      }
      setDraftInfo("error" in r ? r : { source: r.source, why: r.why, note: r.note });
    });
  }

  function insert(id: string) {
    const r = saved.find((x) => x.id === id);
    if (!r || !box.current) return;
    box.current.value = r.body.replaceAll("{{name}}", first);
    box.current.focus();
  }

  function insertArticle(url: string) {
    const a = articles.find((x) => x.url === url);
    if (!a || !box.current) return;
    const t = box.current;
    const add = `${a.title}: ${a.url}`;
    t.value = t.value.trim() ? `${t.value.trimEnd()}\n\n${add}` : `Hi ${first},\n\nThis article explains the steps:\n${add}`;
    t.focus();
  }

  return (
    // React clears the form after each send; on an error, a new key brings the typed text back.
    <form action={action} className={`card composer ${kind === "note" ? "is-note" : ""}`} key={errKey(state)}>
      <input type="hidden" name="number" value={number} />
      <input type="hidden" name="kind" value={kind} />
      <div className="row between composer-head">
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={kind === "reply"} onClick={() => setKind("reply")}>Reply to {first}</button>
          <button type="button" role="tab" aria-selected={kind === "note"} onClick={() => setKind("note")}>Internal note</button>
        </div>
        {kind === "reply" && (
          <button type="button" className="btn btn-sm ai-btn" onClick={draft} disabled={drafting} style={{ marginLeft: "auto", marginRight: 8 }}>
            <Icon name="sparkles" size={14} /> {drafting ? "Drafting…" : "Draft reply"}
          </button>
        )}
        {saved.length > 0 && kind === "reply" && (
          <select className="select" style={{ width: "auto", height: 32 }} aria-label="Insert a saved reply" value="" onChange={(e) => insert(e.target.value)}>
            <option value="">Insert saved reply…</option>
            {saved.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </select>
        )}
        {articles.length > 0 && kind === "reply" && (
          <select className="select" style={{ width: "auto", maxWidth: 220, height: 32 }} aria-label="Insert a help article link" value="" onChange={(e) => insertArticle(e.target.value)}>
            <option value="">Insert article link…</option>
            {articles.map((a) => <option key={a.url} value={a.url}>{a.title}</option>)}
          </select>
        )}
      </div>
      <textarea
        ref={box}
        name="body"
        className="textarea"
        rows={5}
        required
        maxLength={10000}
        defaultValue={state?.error ? state.values?.body : ""}
        placeholder={kind === "note" ? "Only your team can see notes…" : `Write your reply to ${first}…`}
        aria-label={kind === "note" ? "Internal note" : "Reply"}
      />
      {kind === "reply" && draftInfo && ("error" in draftInfo ? <p className="form-error">{draftInfo.error}</p> : (
        <p className="faint draft-info" role="status">
          <span className={`badge ${draftInfo.source === "ai" ? "badge-accent" : ""}`}>{draftInfo.source === "ai" ? "Claude" : "Built-in"}</span>{" "}
          {draftInfo.why} Check it before sending.{draftInfo.note ? ` ${draftInfo.note}` : ""}
        </p>
      ))}
      {kind === "reply" && draftInfo && !("error" in draftInfo) && (
        <AiRating feature="reply_draft" refId={`t-${number}`} source={draftInfo.source === "ai" ? "ai" : "built-in"} action={rateAiAction} label="Was this draft useful?" />
      )}
      <label className="attach"><Icon name="upload" size={14} /> <span>Attach files (screenshots, PDF, logs · up to 3)</span>
        <input type="file" name="files" multiple accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.log" aria-label="Attach files" /></label>
      {state?.error && <p className="form-error">{state.error}</p>}
      <div className="row between" style={{ flexWrap: "wrap" }}>
        <span className="faint">{kind === "note" ? "Notes are never shown to the customer." : `${first} sees this on their ticket page.`}</span>
        <div className="row" style={{ gap: 8 }}>
          {kind === "reply" && (
            <select name="status" className="select" style={{ width: "auto" }} aria-label="Status after sending" defaultValue="pending">
              <option value="">Keep status</option>
              <option value="pending">Send and set Pending</option>
              <option value="solved">Send and set Solved</option>
            </select>
          )}
          <SubmitButton pending="Sending…">
            <Icon name={kind === "note" ? "file" : "arrowRight"} size={16} /> {kind === "note" ? "Add note" : "Send"}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}

/** A select that saves as soon as it changes. */
export function AutoSelect({ number, name, value, label, options }: {
  number: number; name: string; value: string; label: string; options: { value: string; label: string }[];
}) {
  return (
    <form action={updateTicketAction} className="field">
      <input type="hidden" name="number" value={number} />
      <span className="label">{label}</span>
      <select key={value} name={name} className="select" defaultValue={value} aria-label={label}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </form>
  );
}

export function TagsForm({ number, tags }: { number: number; tags: string[] }) {
  return (
    <form action={updateTicketAction} className="field" key={tags.join(",")}>
      <input type="hidden" name="number" value={number} />
      <span className="label">Tags</span>
      <div className="row" style={{ gap: 6 }}>
        <input className="input" name="tags" defaultValue={tags.join(", ")} placeholder="billing, bug" aria-label="Tags" />
        <button className="btn btn-sm" style={{ height: 40 }}>Save</button>
      </div>
    </form>
  );
}

export function NewTicketForm({ agents, templates = [] }: { agents: { id: string; name: string }[]; templates?: Template[] }) {
  const [state, action] = useActionState(newTicketAction, undefined);
  const [tpl, setTpl] = useState<Template | null>(null);
  // A template fills subject, message, priority and category; the form remounts with those values (key).
  const v: Record<string, string | undefined> = tpl ? { ...(state?.values ?? {}), subject: tpl.subject, body: tpl.body, priority: tpl.priority, category: tpl.category ?? "" } : state?.values ?? {};
  return (
    <form action={action} className="card card-pad stack" key={JSON.stringify(v) + (tpl?.id ?? "")} style={{ maxWidth: 720 }}>
      {templates.length > 0 && (
        <label className="field"><span className="label">Start from a template</span>
          <select className="select" value={tpl?.id ?? ""} aria-label="Start from a template" onChange={(e) => setTpl(templates.find((t) => t.id === e.target.value) ?? null)}>
            <option value="">No template</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
      )}
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="grid cols-2">
        <label className="field"><span className="label">Customer name</span>
          <input className="input" name="customer" required maxLength={80} defaultValue={v.customer} /></label>
        <label className="field"><span className="label">Customer email</span>
          <input className="input" name="email" type="email" required defaultValue={v.email} /></label>
      </div>
      <label className="field"><span className="label">Subject</span>
        <input className="input" name="subject" required maxLength={160} defaultValue={v.subject} /></label>
      <label className="field"><span className="label">What did the customer say?</span>
        <textarea className="textarea" name="body" required rows={6} defaultValue={v.body} /></label>
      <div className="grid cols-2">
        <label className="field"><span className="label">Priority</span>
          <select className="select" name="priority" defaultValue={v.priority || "normal"}>
            <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
          </select></label>
        <label className="field"><span className="label">Category</span>
          <select className="select" name="category" defaultValue={v.category ?? ""} aria-label="Category">
            <option value="">Read it from the text</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select></label>
        <label className="field"><span className="label">Assign to</span>
          <select className="select" name="assignee" defaultValue="">
            <option value="">Nobody yet (or the category's rule)</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></label>
      </div>
      <div><SubmitButton pending="Creating…">Create ticket</SubmitButton></div>
    </form>
  );
}

export function CustomerForm({ c }: { c: { id: string; name: string; company: string; notes: string } }) {
  const [state, action] = useActionState(updateCustomerAction, undefined);
  const v = state?.error ? state.values ?? {} : c;
  return (
    <form action={action} className="stack" key={state?.error ? errKey(state) : `${c.name}|${c.company}|${c.notes}`}>
      <input type="hidden" name="id" value={c.id} />
      <label className="field"><span className="label">Name</span><input className="input" name="name" required maxLength={80} defaultValue={v.name} /></label>
      <label className="field"><span className="label">Company</span><input className="input" name="company" maxLength={80} defaultValue={v.company} /></label>
      <label className="field"><span className="label">Notes for the team</span>
        <textarea className="textarea" name="notes" rows={4} maxLength={2000} defaultValue={v.notes} placeholder="e.g. Prefers email, on the Business plan" /></label>
      {state?.error && <p className="form-error">{state.error}</p>}
      <div className="row" style={{ gap: 10 }}>
        <SubmitButton className="btn btn-primary btn-sm" pending="Saving…">Save profile</SubmitButton>
        {state && !state.error && <span className="badge badge-ok" role="status"><Icon name="check" size={12} /> Saved</span>}
      </div>
    </form>
  );
}

export function SaveReplyForm() {
  const [state, action] = useActionState(saveReplyAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="card card-pad stack" key={errKey(state)}>
      <h2 style={{ fontSize: 16 }}>New saved reply</h2>
      {state?.error && <p className="form-error">{state.error}</p>}
      <label className="field"><span className="label">Title</span>
        <input className="input" name="title" required maxLength={80} defaultValue={v.title} placeholder="e.g. Password reset steps" /></label>
      <label className="field"><span className="label">Text</span>
        <textarea className="textarea" name="body" required rows={5} defaultValue={v.body} placeholder={"Hi {{name}},\n\n…"} /></label>
      <p className="faint">Use <span className="kbd">{"{{name}}"}</span> for the customer&apos;s first name.</p>
      <div><SubmitButton pending="Saving…">Save reply</SubmitButton></div>
    </form>
  );
}

// ---------- Customer side ----------

export function PublicTicketForm({ ws }: { ws: string }) {
  const [state, action] = useActionState(submitTicketAction, undefined);
  const v = state?.values ?? {};
  return (
    <form action={action} className="stack" key={JSON.stringify(v)} id="ticket-form">
      <input type="hidden" name="ws" value={ws} />
      {/* Honeypot field: hidden from people, bots fill it in. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="sr-only" aria-hidden="true" />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="grid cols-2">
        <label className="field"><span className="label">Your name</span>
          <input className="input" name="customer" required maxLength={80} autoComplete="name" defaultValue={v.customer} /></label>
        <label className="field"><span className="label">Email</span>
          <input className="input" name="email" type="email" required autoComplete="email" defaultValue={v.email} /></label>
      </div>
      <label className="field"><span className="label">Subject</span>
        <input className="input" name="subject" required maxLength={160} defaultValue={v.subject} /></label>
      <label className="field"><span className="label">How can we help?</span>
        <textarea className="textarea" name="body" required rows={6} defaultValue={v.body} /></label>
      <label className="field"><span className="label">Screenshots or files (optional, up to 3)</span>
        <input className="input" type="file" name="files" multiple accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.log" style={{ paddingTop: 8 }} /></label>
      <SubmitButton className="btn btn-primary btn-lg" pending="Sending…">Send request</SubmitButton>
    </form>
  );
}

export function CustomerReplyForm({ token }: { token: string }) {
  const [state, action] = useActionState(customerReplyAction, undefined);
  return (
    <form action={action} className="card card-pad stack" key={errKey(state)}>
      {state?.error && <p className="form-error">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" style={{ justifySelf: "start" }}><Icon name="check" size={13} /> Message sent</p>}
      <input type="hidden" name="token" value={token} />
      <label className="field"><span className="label">Add a message</span>
        <textarea className="textarea" name="body" required rows={4} defaultValue={state?.error ? state.values?.body : ""} /></label>
      <label className="field"><span className="label">Attach files (optional)</span>
        <input className="input" type="file" name="files" multiple accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.log" style={{ paddingTop: 8 }} /></label>
      <div><SubmitButton pending="Sending…">Send</SubmitButton></div>
    </form>
  );
}
