import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { Avatar, LabelChip, PriorityBadge, RefTag, RegressionBadge, SeverityBadge, StatusBadge, ago, formatBytes } from "@/components/bits.tsx";
import { listReleases } from "@/lib/releases.ts";
import { ReportCheck } from "@/components/report-check.tsx";
import { reportGaps, reportScore, summarize } from "@/lib/report-check.ts";
import { classify, handoff, parseEvidence, troubleshoot } from "@/lib/g13-rules.ts";
import { SEVERITY_LABEL as SEV } from "@/lib/meta.ts";
import { STATUS_LABEL as ST, PRIORITY_LABEL as PRI } from "@/lib/flow.ts";
import { ApplySuggestion, Handoff } from "@/components/g13.tsx";
import { headers } from "next/headers";
import { aiAvailable } from "@p10/core/ai.ts";
import { AttachForm, CommentForm, MetaForm, MoveForm } from "@/components/forms.tsx";
import { TriagePanel } from "@/components/ai.tsx";
import { myRatings } from "@p10/core/ai-feedback.ts";
import { auth } from "@/lib/auth.ts";
import { getBug, members } from "@/lib/bugs.ts";
import { movesFor } from "@/lib/flow.ts";

export async function generateMetadata({ params }: { params: Promise<{ ref: string }> }) {
  return { title: decodeURIComponent((await params).ref).toUpperCase() };
}

const STEP = ["new", "in_progress", "fixed", "closed"] as const;
const STEP_LABEL = { new: "Reported", in_progress: "In progress", fixed: "Fixed", closed: "Verified" };

export default async function BugPage({ params }: { params: Promise<{ ref: string }> }) {
  const s = await auth.requireSession();
  const found = await getBug(s.workspaceId, decodeURIComponent((await params).ref));
  if (!found) notFound();
  const { bug: b, files, events } = found;
  const [team, allReleases] = await Promise.all([members(s.workspaceId), listReleases(s.workspaceId)]);
  const releases = allReleases.filter((r) => r.project_id === b.project_id);
  const images = files.filter((f) => f.mime.startsWith("image/"));
  const others = files.filter((f) => !f.mime.startsWith("image/"));
  const at = STEP.indexOf(b.status);
  const closedOther = b.status === "closed" && b.resolution !== "fixed";
  // G13: evidence, suggestions and the developer handoff (all built from this report only).
  const ev = parseEvidence(b.console_log, b.network_log);
  const text = `${b.title}\n${b.description}\n${b.steps}\n${b.actual}`;
  const sug = classify(text, ev);
  const hints = troubleshoot(text, ev);
  const newLabels = sug.labels.filter((l) => !b.labels.includes(l.label));
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost"}`;
  const ref = `${b.key}-${b.number}`;
  const md = handoff({ ref, title: b.title, severity: b.severity, priority: PRI[b.priority], status: ST[b.status], labels: b.labels, project: b.project_name,
    pageUrl: b.page_url, environment: b.environment, description: b.description, steps: b.steps, expected: b.expected, actual: b.actual,
    foundIn: b.found_version, regression: b.regression, files, link: `${origin}/app/b/${ref}` }, ev, hints);
  const check = { title: b.title, description: b.description, steps: b.steps, expected: b.expected, actual: b.actual, environment: b.environment,
    severity: b.severity, found_in: b.found_in, from_form: b.from_form, files: files.length, images: images.length };

  return (
    <>
      <div className="row" style={{ marginBottom: 14 }}>
        <Link href="/app" className="btn btn-ghost btn-sm"><Icon name="arrowLeft" size={15} /> All bugs</Link>
      </div>
      <header className="bug-head">
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <RefTag k={b.key} n={b.number} color={b.color} />
          <span className="faint">{b.project_name}</span>
        </div>
        <h1 className="page-title">{b.title}</h1>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <StatusBadge status={b.status} resolution={b.resolution} />
          <PriorityBadge priority={b.priority} />
          <SeverityBadge severity={b.severity} />
          {b.regression && <RegressionBadge />}
          {b.labels.map((l) => <LabelChip key={l} label={l} href={`/app?view=all&label=${l}`} />)}
          {b.from_form && <span className="badge"><Icon name="external" size={11} /> Public form</span>}
          {b.dup_key && (
            <Link className="badge badge-accent" href={`/app/b/${b.dup_key}-${b.dup_number}`}>Duplicate of {b.dup_key}-{b.dup_number}</Link>
          )}
        </div>
        {!closedOther && (
          <ol className="flow" aria-label="Progress">
            {STEP.map((st, i) => (
              <li key={st} data-done={i < at || (st === "closed" && b.status === "closed")} data-now={i === at && b.status !== "closed"}>
                <span className="flow-dot">{i < at || b.status === "closed" ? <Icon name="check" size={12} /> : i + 1}</span>
                {STEP_LABEL[st]}
              </li>
            ))}
          </ol>
        )}
      </header>

      <div className="ticket">
        <div className="stack" style={{ gap: 16 }}>
          <section className="card card-pad stack report">
            {b.page_url && <p style={{ margin: 0 }}><span className="faint">Page: </span><a href={b.page_url} target="_blank" rel="noopener noreferrer nofollow" className="strong-link mono" style={{ wordBreak: "break-all" }}>{b.page_url}</a></p>}
            {b.description && <div><h2 className="h-sec">What went wrong</h2><p className="pre">{b.description}</p></div>}
            {b.steps && <div><h2 className="h-sec">Steps to reproduce</h2><p className="pre">{b.steps}</p></div>}
            {(b.expected || b.actual) && (
              <div className="grid cols-2">
                <div className="ea ea-ok"><h2 className="h-sec">Expected</h2><p>{b.expected || "—"}</p></div>
                <div className="ea ea-bad"><h2 className="h-sec">Actual</h2><p>{b.actual || "—"}</p></div>
              </div>
            )}
          </section>

          {b.status !== "closed" && (
            <ReportCheck bugId={b.id} summary={summarize(check)} gaps={reportGaps(check)} score={reportScore(check)}
              reporterEmail={b.reporter_email} title={b.title} ai={aiAvailable()} rating={(await myRatings(s, "report_check", [`b-${b.id}`]))[`report_check:b-${b.id}`] ?? 0} />
          )}

          {(ev.errors.length > 0 || ev.requests.length > 0 || b.console_log || b.network_log) && (
            <section className="card card-pad stack" aria-label="Console and network evidence">
              <h2 className="h-sec">Console &amp; network <span className="faint">({ev.errors.length} error{ev.errors.length === 1 ? "" : "s"}, {ev.requests.length} failed request{ev.requests.length === 1 ? "" : "s"}{ev.warnings ? `, ${ev.warnings} warnings skipped` : ""})</span></h2>
              {ev.errors.map((e) => <p key={e.message} className="mono evidence-line" style={{ margin: 0 }}>{e.message}{e.count > 1 && <span className="faint"> ×{e.count}</span>}</p>)}
              {ev.requests.map((r) => <p key={`${r.method}${r.path}${r.status}`} className="mono evidence-line" style={{ margin: 0 }}>{r.method} {r.path} <span className="badge badge-bad">{r.status}</span></p>)}
              <details><summary className="faint">Show the pasted text</summary><pre className="pre mono" style={{ fontSize: 12 }}>{[b.console_log, b.network_log].filter(Boolean).join("\n\n")}</pre></details>
            </section>
          )}

          <section className="card card-pad stack" aria-label="Check first">
            <h2 className="h-sec">Check first</h2>
            <ul className="hints">{hints.map((x) => <li key={x.title}><strong>{x.title}.</strong> <span className="muted">{x.detail}</span></li>)}</ul>
          </section>

          <section className="card card-pad stack" aria-label="Developer handoff">
            <h2 className="h-sec">Developer handoff</h2>
            <Handoff markdown={md} fileName={`${ref}.md`} />
          </section>

          <section className="card card-pad stack" aria-label="Screenshots and files">
            <h2 className="h-sec">Screenshots &amp; files <span className="faint">({files.length})</span></h2>
            {images.length > 0 && (
              <div className="gallery">
                {images.map((f) => (
                  <a key={f.id} href={`/api/files/${f.id}?inline=1`} target="_blank" rel="noreferrer" className="shot">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/files/${f.id}?inline=1`} alt={f.name} />
                    <span className="shot-cap"><span className="ellipsis">{f.name}</span><span>{formatBytes(f.size_bytes)}</span></span>
                  </a>
                ))}
              </div>
            )}
            {others.map((f) => (
              <a key={f.id} href={`/api/files/${f.id}?inline=1`} target="_blank" rel="noreferrer" className="file-line">
                <Icon name="file" size={16} /> <span className="ellipsis" style={{ flex: 1 }}>{f.name}</span>
                <span className="faint">{formatBytes(f.size_bytes)} · {f.uploader_name}</span>
              </a>
            ))}
            {files.length === 0 && <p className="faint">No screenshots yet.</p>}
            <AttachForm bugId={b.id} />
          </section>

          <section className="stack" aria-label="History">
            <h2 className="h-sec">History</h2>
            <ol className="history">
              {events.map((e) =>
                e.kind === "comment" ? (
                  <li key={e.id} className="card msg">
                    <div className="row" style={{ gap: 8 }}>
                      <Avatar name={e.actor} size={24} /><strong>{e.actor}</strong><span className="faint">{ago(e.created_at)}</span>
                    </div>
                    <p className="pre">{e.body}</p>
                  </li>
                ) : (
                  <li key={e.id} className={`event ev-${e.kind}`}>
                    <span><strong>{e.actor}</strong> {e.body} · {ago(e.created_at)}</span>
                  </li>
                ),
              )}
            </ol>
            <CommentForm bugId={b.id} />
          </section>
        </div>

        <aside className="stack" style={{ gap: 16 }}>
          <div className="card side-card">
            <h2 className="h-sec">Next step</h2>
            <MoveForm bugId={b.id} moves={movesFor(b.status)} status={b.status} />
          </div>
          {b.status !== "closed" && (sug.severity !== b.severity || newLabels.length > 0) && (
            <section className="card side-card stack" aria-label="Suggested classification" style={{ gap: 8 }}>
              <h2 className="h-sec">Suggested classification</h2>
              {sug.severity !== b.severity && <p style={{ margin: 0, fontSize: 14 }}>Severity <strong>{SEV[sug.severity]}</strong> <span className="faint">(now {SEV[b.severity]}): {sug.why}</span></p>}
              {newLabels.length > 0 && <p style={{ margin: 0, fontSize: 14 }}>Labels {newLabels.map((l) => <span key={l.label} className="badge" title={l.why} style={{ marginRight: 4 }}>{l.label}</span>)} <span className="faint">{newLabels.map((l) => `${l.label}: ${l.why}`).join("; ")}</span></p>}
              <ApplySuggestion refId={ref} severity={sug.severity} labels={newLabels.map((l) => l.label)} label="Apply suggestion" />
            </section>
          )}
          {b.status !== "closed" && <TriagePanel bugId={b.id} priority={b.priority} rating={(await myRatings(s, "triage", [`b-${b.id}`]))[`triage:b-${b.id}`] ?? 0} />}
          <div className="card side-card">
            <MetaForm key={`${b.assignee_id}-${b.priority}-${b.severity}-${b.labels.join()}-${b.found_in}-${b.fixed_in}-${b.regression}`} bugId={b.id} assigneeId={b.assignee_id} priority={b.priority} team={team}
              severity={b.severity} labels={b.labels} foundIn={b.found_in} fixedIn={b.fixed_in} regression={b.regression} releases={releases} />
          </div>
          <dl className="card side-card facts">
            <div><dt>Reporter</dt><dd>{b.reporter_name}{b.reporter_email && <span className="faint"> · {b.reporter_email}</span>}</dd></div>
            <div><dt>Environment</dt><dd>{b.environment || "—"}</dd></div>
            <div><dt>Found in</dt><dd>{b.found_version ? `${b.key} ${b.found_version}` : "—"}</dd></div>
            <div><dt>Fixed in</dt><dd>{b.fixed_version ? `${b.key} ${b.fixed_version}` : "—"}</dd></div>
            <div><dt>Reported</dt><dd>{new Date(b.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</dd></div>
            {b.closed_at && <div><dt>Closed</dt><dd>{new Date(b.closed_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</dd></div>}
          </dl>
        </aside>
      </div>
    </>
  );
}
