import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { myRatings } from "@p10/core/ai-feedback.ts";
import { AiRating } from "@p10/core/ui/ai-rating.tsx";
import { rateAiAction } from "../../../account-actions.ts";
import { Empty } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { StatusBadge, ago, rate } from "@/components/bits.tsx";
import { Builder, CopyLink, StatusButtons } from "@/components/forms.tsx";
import { SummaryPanel } from "@/components/ai.tsx";
import { auth } from "@/lib/auth.ts";
import { answerFields, display, summarize, TYPE_INFO, type Field, type Summary } from "@/lib/fields.ts";
import { filesFor, getForm, perDay, submissions } from "@/lib/forms.ts";
import { NotifySettings, RetentionSettings, WebhookSettings } from "@/components/delivery.tsx";
import { deliveries, olderThan, outbox } from "@/lib/settings.ts";
import { RETENTION_LABEL } from "@/lib/delivery.ts";
import { aiAvailable } from "@p10/core/ai.ts";
import { listGroups } from "@/lib/g14.ts";
import { describeRoute, R_LABEL, R_STATUSES, type RStatus } from "@/lib/g14b-rules.ts";
import { listRoutes, pipelineCounts, team } from "@/lib/g14b.ts";
import { RouteForm } from "@/components/g14b.tsx";
import { routeDeleteAction } from "../../../actions.ts";
import { AccessSettings } from "@/components/g14.tsx";
import { ACCESS_LABEL } from "@/lib/g14-rules.ts";
import { deleteFormAction, deleteSubmissionAction, duplicateAction, regenerateLinkAction } from "../../../actions.ts";

const TABS = { build: "Build", answers: "Answers", analytics: "Analytics", share: "Share" } as const;
type Tab = keyof typeof TABS;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const s = await auth.requireSession();
  const f = await getForm(s.workspaceId, (await params).id);
  return { title: f?.title ?? "Form" };
}

export default async function FormPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await auth.requireSession();
  const f = await getForm(s.workspaceId, (await params).id);
  if (!f) notFound();
  const sp = await searchParams;
  const tab: Tab = sp.tab && sp.tab in TABS ? (sp.tab as Tab) : "build";
  const h = await headers();
  const publicUrl = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/f/${f.token}`;

  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <Link href="/app" className="btn btn-ghost btn-sm"><Icon name="arrowLeft" size={15} /> All forms</Link>
      </div>
      <header className="form-head">
        <div className="stack" style={{ gap: 6, minWidth: 0 }}>
          <div className="row" style={{ gap: 8 }}>
            <StatusBadge status={f.status} />
            <span className="faint">{f.submissions} answer{f.submissions === 1 ? "" : "s"} · {f.views} views · {rate(f.submissions, f.views)} completion</span>
          </div>
          <h1 className="page-title">{f.title}</h1>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {f.status !== "draft" && <a className="btn" href={publicUrl} target="_blank" rel="noreferrer"><Icon name="external" size={15} /> Open form</a>}
          <form action={duplicateAction}><input type="hidden" name="formId" value={f.id} /><button className="btn">Duplicate</button></form>
        </div>
      </header>
      <nav className="tabs form-tabs" aria-label="Form sections">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Link key={t} href={`/app/f/${f.id}${t === "build" ? "" : `?tab=${t}`}`} aria-current={t === tab}>
            {TABS[t]}{t === "answers" && <span className="tab-n">{f.submissions}</span>}
          </Link>
        ))}
      </nav>

      {tab === "build" && (sp.made === "ai" || sp.made === "built-in") && (
        <p className="made-note" role="status"><Icon name="sparkles" size={14} /> Drafted from your description {sp.made === "ai" ? "by Claude" : "by the built-in rules"}. Check each question, then publish from the Share tab.</p>
      )}
      {tab === "build" && (sp.made === "ai" || sp.made === "built-in") && (
        <AiRating feature="form_draft" refId={`f-${f.id}`} source={sp.made} initial={(await myRatings(s, "form_draft", [`f-${f.id}`]))[`form_draft:f-${f.id}`] ?? 0} action={rateAiAction} label="Was this draft a good start?" />
      )}
      {tab === "build" && (
        <Builder ai={aiAvailable()} formId={f.id} version={new Date(f.updated_at).toISOString()} groups={await listGroups(s.workspaceId)}
          initial={{ title: f.title, description: f.description, thankYou: f.thank_you, fields: f.fields }} />
      )}
      {tab === "answers" && <Answers ws={s.workspaceId} formId={f.id} fields={answerFields(f.fields)} q={sp.q ?? ""} status={sp.status ?? ""} tag={sp.tag ?? ""} />}
      {tab === "analytics" && <Analytics ws={s.workspaceId} formId={f.id} fields={answerFields(f.fields)} views={f.views} />}
      {tab === "share" && (
        <div className="split grid">
          <section className="card card-pad stack" aria-label="Status">
            <h2 className="h2">Status</h2>
            <p className="muted">
              {f.status === "published" ? `The form is live. ${ACCESS_LABEL[f.access]} can answer.`
                : f.status === "closed" ? "The form is closed. The link shows a closed message and takes no answers."
                : "This is a draft. The link does not work until you publish."}
            </p>
            <StatusButtons formId={f.id} status={f.status} />
          </section>
          <section className="card card-pad stack" aria-label="Routing rules">
            <h2 className="h2">Routing rules</h2>
            <p className="faint" style={{ margin: 0 }}>Applied to each new answer: assign it, tag it, or ask for approval.</p>
            <Routes ws={s.workspaceId} formId={f.id} fields={f.fields} />
          </section>
          <section className="card card-pad stack" aria-label="Who can answer">
            <h2 className="h2">Who can answer</h2>
            <AccessSettings formId={f.id} access={f.access} hasPassword={!!f.password_hash} />
          </section>
          <section className="card card-pad stack" aria-label="Link">
            <h2 className="h2">Share link</h2>
            <CopyLink value={publicUrl} label="Public form link" />
            <span className="label">Embed on a website</span>
            <CopyLink multiline label="Embed code"
              value={`<iframe src="${publicUrl}?embed=1" width="100%" height="800" style="border:0" title="${f.title.replace(/"/g, "&quot;")}"></iframe>`} />
            <form action={regenerateLinkAction}>
              <input type="hidden" name="formId" value={f.id} />
              <button className="btn btn-ghost btn-sm"><Icon name="shield" size={14} /> Make a new link (old one stops working)</button>
            </form>
          </section>
          <Delivery ws={s.workspaceId} f={f} />
          <section className="card card-pad stack danger-zone" aria-label="Delete">
            <h2 className="h2">Delete form</h2>
            <p className="muted">Deletes the form and all {f.submissions} answers. This cannot be undone.</p>
            <form action={deleteFormAction}>
              <input type="hidden" name="formId" value={f.id} />
              <button className="btn btn-danger"><Icon name="trash" size={15} /> Delete this form</button>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(d));

async function Delivery({ ws, f }: { ws: string; f: { id: string; webhook_url: string; webhook_secret: string; notify_emails: string[]; retention_days: number; purged: number } }) {
  const [log, box, old] = await Promise.all([deliveries(ws, f.id), outbox(ws, f.id), olderThan(ws, f.id, f.retention_days)]);
  return (
    <>
      <section className="card card-pad stack" aria-label="Webhook settings">
        <h2 className="h2">Webhook</h2>
        <p className="muted" style={{ margin: 0 }}>Send every new answer to another system as signed JSON, for example a CRM or a Slack bot.</p>
        <WebhookSettings formId={f.id} url={f.webhook_url} secret={f.webhook_secret} />
        {log.length > 0 && (
          <ul className="deliveries" aria-label="Recent deliveries">
            {log.map((d) => (
              <li key={d.id}>
                <span className={`badge ${d.ok ? "badge-ok" : "badge-bad"}`}>{d.status ?? "—"}</span>
                <span>{d.submission_number ? `Answer #${d.submission_number}` : "Test"}</span>
                <span className="faint">{d.ok ? `${d.ms} ms` : d.error}</span>
                <span className="faint" style={{ marginLeft: "auto" }}>{when(d.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card card-pad stack" aria-label="Notification settings">
        <h2 className="h2">Email notifications</h2>
        <NotifySettings formId={f.id} emails={f.notify_emails} />
        {box.waiting > 0 && (
          <div className="stack" style={{ gap: 6 }}>
            <p className="faint" style={{ margin: 0 }}>{box.waiting} email{box.waiting === 1 ? "" : "s"} waiting. They are sent once an email service is connected during account setup.</p>
            {box.latest.map((e) => <div key={e.id} className="outbox-line"><strong>{e.subject}</strong> <span className="faint">to {e.to_list.join(", ")}</span></div>)}
          </div>
        )}
      </section>
      <section className="card card-pad stack" aria-label="Data retention settings">
        <h2 className="h2">Data retention</h2>
        <p className="muted" style={{ margin: 0 }}>Keep personal data only as long as you need it. Old answers and their files are deleted automatically.</p>
        <RetentionSettings formId={f.id} days={f.retention_days} />
        <p className="faint" style={{ margin: 0 }}>
          {f.retention_days ? `${RETENTION_LABEL[f.retention_days]}.` : "Answers are kept until you delete them."}
          {old > 0 && ` ${old} answer${old === 1 ? " is" : "s are"} older than that and will be deleted the next time the app is opened.`}
          {f.purged > 0 && ` ${f.purged} answer${f.purged === 1 ? "" : "s"} deleted so far.`}
        </p>
      </section>
    </>
  );
}

async function Answers({ ws, formId, fields, q, status, tag }: { ws: string; formId: string; fields: Field[]; q: string; status: string; tag: string }) {
  const st = (R_STATUSES as readonly string[]).includes(status) ? status : "";
  const [rows, files, counts] = await Promise.all([submissions(ws, formId, q, { status: st, tag }), filesFor(ws, formId), pipelineCounts(ws, formId)]);
  const link = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ tab: "answers", ...(q && { q }), ...(st && { status: st }), ...(tag && { tag }), ...patch });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    return `/app/f/${formId}?${p}`;
  };
  return (
    <div className="stack">
      <div className="row between" style={{ flexWrap: "wrap" }}>
        <form className="search-box" role="search" action={`/app/f/${formId}`}>
          <input type="hidden" name="tab" value="answers" />
          <Icon name="search" />
          <input className="input" type="search" name="q" defaultValue={q} placeholder="Search answers" aria-label="Search answers" />
        </form>
        <a className="btn" href={`/api/forms/${formId}/csv`} download><Icon name="download" size={15} /> Download CSV</a>
      </div>
      <nav className="tabs" aria-label="Filter by status">
        <Link href={link({ status: "" })} aria-current={!st}>All</Link>
        {R_STATUSES.map((x) => <Link key={x} href={link({ status: x })} aria-current={st === x}>{R_LABEL[x]} ({counts.status[x] ?? 0})</Link>)}
      </nav>
      {counts.tags.length > 0 && (
        <nav className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-label="Filter by tag">
          {tag && <Link href={link({ tag: "" })} className="btn btn-ghost btn-sm">All tags</Link>}
          {counts.tags.map((t) => <Link key={t.tag} href={link({ tag: t.tag })} className={`chip ${tag === t.tag ? "on" : ""}`} aria-current={tag === t.tag}>#{t.tag} {t.n}</Link>)}
        </nav>
      )}
      <p className="muted">{rows.length} answer{rows.length === 1 ? "" : "s"}{q && <> matching <strong>“{q}”</strong></>}{st && <> · {R_LABEL[st as RStatus]}</>}{tag && <> · #{tag}</>}</p>
      <div className="card" style={{ overflow: "hidden" }}>
        {rows.length === 0 ? (
          <Empty icon={q ? "search" : "list"} title={q ? "No answers match" : "No answers yet"} sub={q ? "Try another word." : "Share the form link to start collecting answers."} />
        ) : (
          <div className="table-wrap answers-wrap">
            <table className="table answers">
              <thead>
                <tr><th>#</th><th>When</th><th>Status</th><th>Tags</th><th>Assigned</th>{fields.map((f) => <th key={f.id} title={f.label}>{f.label}</th>)}<th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {rows.slice(0, 300).map((r) => (
                  <tr key={r.id}>
                    <td className="mono"><Link href={`/app/f/${formId}/r/${r.number}`} className="strong-link" aria-label={`Open response ${r.number}`}>{r.number}</Link></td>
                    <td className="faint nowrap">{ago(r.created_at)}</td>
                    <td><span className={`badge rs-${r.status}`}>{R_LABEL[r.status as RStatus] ?? r.status}</span></td>
                    <td className="nowrap">{r.tags.map((t) => <span key={t} className="chip" style={{ marginRight: 4 }}>#{t}</span>)}</td>
                    <td className="faint nowrap">{r.assignee_name ?? "—"}</td>
                    {fields.map((f) => {
                      const file = f.type === "file" ? files.get(`${r.id}:${f.id}`) : undefined;
                      return (
                        <td key={f.id}><span className="cell">{file ? <a href={`/api/files/${file.id}`} className="file-link"><Icon name="download" size={12} /> {display(r.answers[f.id])}</a>
                          : f.type === "rating" && r.answers[f.id] ? "★".repeat(Number(r.answers[f.id])) : display(r.answers[f.id]) || <span className="faint">—</span>}</span></td>
                      );
                    })}
                    <td>
                      <form action={deleteSubmissionAction}>
                        <input type="hidden" name="submissionId" value={r.id} />
                        <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete answer ${r.number}`}><Icon name="trash" size={14} /></button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {rows.length > 300 && <p className="faint">Showing the newest 300. Download the CSV for all {rows.length}.</p>}
    </div>
  );
}

async function Analytics({ ws, formId, fields, views }: { ws: string; formId: string; fields: Field[]; views: number }) {
  const [rows, days] = await Promise.all([submissions(ws, formId), perDay(ws, formId)]);
  const sum = summarize(fields, rows.map((r) => r.answers));
  const top = Math.max(1, ...days.map((d) => d.n));
  const week = days.slice(7).reduce((a, d) => a + d.n, 0);
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="grid cols-4">
        <div className="card stat"><div className="stat-label">Views</div><div className="stat-value">{views}</div></div>
        <div className="card stat"><div className="stat-label">Answers</div><div className="stat-value">{rows.length}</div></div>
        <div className="card stat tone-ok"><div className="stat-label">Completion rate</div><div className="stat-value">{rate(rows.length, views)}</div></div>
        <div className="card stat"><div className="stat-label">Last 7 days</div><div className="stat-value">{week}</div></div>
      </div>
      <section className="card card-pad stack" aria-label="Answers per day">
        <h2 className="h2">Answers per day</h2>
        <div className="bars" role="img" aria-label={`Answers per day for the last 14 days. ${week} in the last 7 days.`}>
          {days.map((d) => (
            <div key={d.day} className="bar" title={`${d.day}: ${d.n}`}>
              <span className="bar-n">{d.n || ""}</span>
              <span className="bar-fill" style={{ height: `${(d.n / top) * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="bar-labels" aria-hidden="true">
          {days.map((d, i) => <span key={d.day}>{i % 2 === 1 ? new Date(d.day).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}</span>)}
        </div>
      </section>
      <div className="grid cols-2">
        {fields.map((f, i) => <QuestionCard key={f.id} formId={formId} n={i + 1} field={f} s={sum[f.id]!} total={rows.length} />)}
      </div>
    </div>
  );
}

function QuestionCard({ formId, n, field: f, s, total }: { formId: string; n: number; field: Field; s: Summary; total: number }) {
  return (
    <section className="card card-pad stack q-card" aria-label={`Results: ${f.label}`}>
      <div className="row between" style={{ gap: 8, alignItems: "start" }}>
        <h3 className="q-card-title"><span className="q-n">{n}</span> {f.label}</h3>
        <span className="badge">{TYPE_INFO[f.type].label}</span>
      </div>
      <p className="faint">{s.answered} of {total} answered</p>
      {s.kind === "options" && (
        <div className="stack" style={{ gap: 8 }}>
          {s.counts.map((c) => {
            const pct = s.answered ? Math.round((c.n / s.answered) * 100) : 0;
            const best = c.n > 0 && c.n === Math.max(...s.counts.map((x) => x.n));
            return (
              <div key={c.option} className="opt-row">
                <span className="opt-name">{c.option}</span>
                <span className="meter"><span className={best ? "best" : ""} style={{ width: `${pct}%` }} /></span>
                <span className="num">{pct}% <span className="faint">({c.n})</span></span>
              </div>
            );
          })}
        </div>
      )}
      {s.kind === "rating" && (
        <div className="rating-sum">
          <div className="big-num">{s.average || "—"}<span className="faint"> / 5</span></div>
          <div className="stack" style={{ gap: 5, flex: 1 }}>
            {[5, 4, 3, 2, 1].map((st) => (
              <div key={st} className="opt-row">
                <span className="opt-name">{st} ★</span>
                <span className="meter"><span className="star-fill" style={{ width: `${s.answered ? (s.counts[st - 1]! / s.answered) * 100 : 0}%` }} /></span>
                <span className="num faint">{s.counts[st - 1]}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {s.kind === "number" && (
        <div className="grid cols-3 num-sum">
          <div><span className="faint">Average</span><strong>{s.average}</strong></div>
          <div><span className="faint">Smallest</span><strong>{s.min}</strong></div>
          <div><span className="faint">Largest</span><strong>{s.max}</strong></div>
        </div>
      )}
      {s.kind === "text" && (
        s.latest.length ? (
          <ul className="latest" aria-label="Latest answers">{s.latest.map((t, i) => <li key={i}>{t}</li>)}</ul>
        ) : <p className="faint">No answers yet.</p>
      )}
      {(f.type === "long" || f.type === "short") && s.answered >= 2 && <SummaryPanel formId={formId} fieldId={f.id} label={f.label} />}
    </section>
  );
}

async function Routes({ ws, formId, fields }: { ws: string; formId: string; fields: Field[] }) {
  const [routes, people] = await Promise.all([listRoutes(ws, formId), team(ws)]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  return (
    <div className="stack" style={{ gap: 8 }}>
      {routes.map((r, i) => (
        <div key={r.id} className="row between" style={{ gap: 8 }}>
          <span style={{ fontSize: 14 }}>{describeRoute(r, fields, names)}</span>
          <form action={routeDeleteAction}>
            <input type="hidden" name="routeId" value={r.id} />
            <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete rule ${i + 1}`}><Icon name="trash" size={13} /></button>
          </form>
        </div>
      ))}
      <RouteForm formId={formId} fields={fields} team={people.map((p) => ({ id: p.id, name: p.name }))} />
    </div>
  );
}
