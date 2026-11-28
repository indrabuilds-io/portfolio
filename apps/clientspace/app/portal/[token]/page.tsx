import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ThemeToggle } from "@p10/core/ui/client.tsx";
import { FileThumb, StatusBadge, ago, dueText, fileKind, initials } from "@/components/bits.tsx";
import { DecideForm, Upload } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { formatBytes } from "@/lib/filetype.ts";
import { clientApprovals, clientFiles, expiredPortal, portalByToken, portalComments } from "@/lib/portal.ts";
import { portalUploadAction, toggleClientTaskAction } from "../../actions.ts";
import { FulfilForm } from "@/components/hub-forms.tsx";
import { hubFor } from "@/lib/hub-data.ts";
import { progress } from "@/lib/hub.ts";
import { getBrand, listProjects } from "@/lib/g8.ts";
import { brandName } from "@/lib/g8-rules.ts";
import { welcomedAction } from "../../actions.ts";

export const metadata = { title: "Your client space", robots: { index: false } };

/** What the client sees through their secret link. No sign-in, no internal data. */
export default async function Portal({ params }: { params: Promise<{ token: string }> }) {
  await auth.ready();
  const { token } = await params;
  const c = await portalByToken(token);
  if (!c) {
    const old = await expiredPortal(token);
    if (!old) notFound();
    return (
      <main id="main" tabIndex={-1} className="l-wrap stack" style={{ padding: "96px 0", gap: 12, maxWidth: 560 }}>
        <span className="empty-icon"><Icon name="clock" size={22} /></span>
        <h1 style={{ fontSize: 28 }}>This link has expired</h1>
        <p className="muted">For your security, links to this space stop working after a set time. Ask {old.agency_name} to send you a new one.</p>
      </main>
    );
  }
  const [approvals, files, hub, brand, projects] = await Promise.all([clientApprovals(c.id), clientFiles(c.id), hubFor(c.id), getBrand(c.workspace_id), listProjects(c.id)]);
  const agency = brandName(brand, c.agency_name);
  const viewOnly = c.can_approve === false;
  const today = new Date().toISOString().slice(0, 10);
  const prog = progress(hub.milestones, today);
  const openRequests = hub.requests.filter((r) => !r.received_at);
  const fmtDay = (d: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(d));
  const comments = await portalComments(c.id, approvals.map((a) => a.id));
  const waiting = approvals.filter((a) => a.status === "pending");
  const done = approvals.filter((a) => a.status !== "pending");
  const fileUrl = (id: string, inline = false) => `/api/portal/${token}/files/${id}${inline ? "?inline=1" : ""}`;
  const first = c.contact_name.split(" ")[0];

  return (
    <div className="portal" style={{ "--accent": brand?.accent ?? c.color, "--accent-2": brand?.accent ?? c.color } as React.CSSProperties}>
      <header className="l-nav">
        <div className="row" style={{ gap: 12 }}>
          {brand?.logo_key
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={`/api/portal/${token}/logo`} alt={`${agency} logo`} height={36} className="agency-logo" />
            : <span className="client-logo" style={{ background: c.color }}>{initials(c.name)}</span>}
          <div>
            <strong>{c.name}</strong>
            <div className="faint">Shared by {agency}</div>
          </div>
        </div>
        <ThemeToggle />
      </header>

      <main id="main" tabIndex={-1} className="l-wrap stack" style={{ gap: 28, padding: "36px 0 64px" }}>
        <section>
          <h1 style={{ fontSize: 32 }}>Hi {first} 👋</h1>
          <p className="muted" style={{ fontSize: 17, marginTop: 6 }}>
            {waiting.length
              ? `${waiting.length} item${waiting.length > 1 ? "s are" : " is"} waiting for your approval.`
              : "Everything is approved. Thank you!"}
          </p>
        </section>

        {!c.welcomed_at && (
          <section className="card card-pad stack welcome-card" aria-label="Welcome" style={{ gap: 10 }}>
            <h2 style={{ fontSize: 18, margin: 0 }}>Welcome to your space with {agency}</h2>
            <ul className="stack" style={{ gap: 4, margin: 0, paddingLeft: 18 }}>
              <li>Follow progress: the bar below shows what is done and what is next.</li>
              <li>Send files we ask for straight from this page.</li>
              <li>{viewOnly ? "See work as it is ready. Reply to your contact with any changes." : "Approve work, or tell us what to change, in one click."}</li>
            </ul>
            <p className="faint" style={{ margin: 0, fontSize: 13 }}>No account needed. Keep this link private: anyone with it can open this space.</p>
            <form action={welcomedAction}><input type="hidden" name="token" value={token} /><button className="btn btn-primary btn-sm">Got it</button></form>
          </section>
        )}

        {projects.length > 1 && (
          <section className="card card-pad stack" aria-label="Your projects" style={{ gap: 8 }}>
            <h2 style={{ fontSize: 18, margin: 0 }}>Your projects</h2>
            <ul className="portal-projects">
              {projects.map((p) => {
                const pct = p.milestones ? Math.round((p.milestones_done / p.milestones) * 100) : null;
                return (
                  <li key={p.id}>
                    <span style={{ flex: 1, minWidth: 0 }}><strong>{p.name}</strong>{p.status === "done" && <span className="badge badge-ok" style={{ marginLeft: 8 }}>Finished</span>}</span>
                    {pct !== null && <span className="faint">{pct}%</span>}
                    {pct !== null && <span className="mini-bar" aria-hidden><span style={{ width: `${pct}%` }} /></span>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {hub.milestones.length > 0 && (
          <section className="card hub-card" aria-label="Project progress">
            <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
              <h2 style={{ fontSize: 18 }}>Project progress</h2>
              <strong style={{ fontSize: 22 }}>{prog.pct}%</strong>
            </div>
            <div className="hub-bar" role="progressbar" aria-valuenow={prog.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress"><span style={{ width: `${prog.pct}%` }} /></div>
            <ol className="hub-steps">
              {hub.milestones.map((m) => {
                const state = m.done_at ? "done" : prog.next?.id === m.id ? "next" : "";
                return (
                  <li key={m.id} className={state}>
                    <span className="hub-dot" aria-hidden="true">{m.done_at && <Icon name="check" size={12} />}</span>
                    <span style={{ flex: 1 }}>{state === "next" ? <strong>{m.title}</strong> : m.title}{state === "next" && <span className="faint"> · up next</span>}</span>
                    {m.due_date && <span className="faint" style={{ fontSize: 13 }}>{m.done_at ? "Done" : fmtDay(m.due_date)}</span>}
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {(openRequests.length > 0 || hub.tasks.length > 0) && (
          <section className="card card-pad stack" aria-label="We need from you">
            <h2 style={{ fontSize: 18 }}>We need from you</h2>
            {openRequests.map((r) => (
              <div key={r.id} className="need-item" aria-label={`Request ${r.title}`} role="group">
                <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <strong>{r.title}</strong>
                  {r.due_date && <span className={`faint ${r.due_date < today ? "late" : ""}`}>by {fmtDay(r.due_date)}</span>}
                </div>
                {r.note && <p className="muted" style={{ margin: 0, fontSize: 14 }}>{r.note}</p>}
                <FulfilForm token={token} requestId={r.id} title={r.title} />
              </div>
            ))}
            {hub.tasks.length > 0 && (
              <ul className="ms-list" aria-label="Your tasks" style={{ paddingTop: openRequests.length ? 12 : 0, borderTop: openRequests.length ? "1px solid var(--line)" : 0 }}>
                {hub.tasks.map((t) => (
                  <li key={t.id}>
                    <form action={toggleClientTaskAction}>
                      <input type="hidden" name="token" value={token} /><input type="hidden" name="taskId" value={t.id} />
                      <button className={`tick ${t.done_at ? "on" : ""}`} role="checkbox" aria-checked={!!t.done_at} aria-label={t.title}>{t.done_at && <Icon name="check" size={12} />}</button>
                    </form>
                    <span style={{ flex: 1 }} className={t.done_at ? "struck" : ""}>{t.title}</span>
                    {t.due_date && !t.done_at && <span className="faint" style={{ fontSize: 13 }}>{fmtDay(t.due_date)}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {waiting.length > 0 && (
          <section className="stack" style={{ gap: 16 }}>
            <h2 className="group-title">Waiting for you</h2>
            {waiting.map((a) => {
              const due = dueText(a.due_date);
              const kind = a.file_mime ? fileKind(a.file_mime) : null;
              const thread = comments.filter((x) => x.approval_id === a.id);
              return (
                <article key={a.id} className="card portal-item" aria-label={a.title}>
                  {a.file_id && kind === "img" && (
                    <a href={fileUrl(a.file_id, true)} target="_blank" rel="noopener" className="portal-preview">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={fileUrl(a.file_id, true)} alt={a.file_name ?? ""} />
                    </a>
                  )}
                  <div className="stack" style={{ padding: 22, gap: 14 }}>
                    <div className="row between" style={{ flexWrap: "wrap" }}>
                      <div>
                        <h3 style={{ fontSize: 20 }}>{a.title}{a.version > 1 && <span className="badge" style={{ marginLeft: 8 }}>v{a.version}</span>}</h3>
                        {due && <p className={`faint ${due.late ? "late" : ""}`}>{due.text}</p>}
                      </div>
                      {a.file_id && (
                        <a href={fileUrl(a.file_id)} className="btn btn-sm"><Icon name="download" size={14} /> {a.file_name}</a>
                      )}
                    </div>
                    {a.description && <p className="muted" style={{ whiteSpace: "pre-wrap" }}>{a.description}</p>}
                    {thread.length > 0 && (
                      <div className="stack" style={{ gap: 8 }}>
                        {thread.map((m) => (
                          <div key={m.id} className={`bubble ${m.from_client ? "client" : ""}`}>
                            <div className="row between"><strong>{m.from_client ? m.author_name : `${m.author_name} · ${c.agency_name}`}</strong><span className="faint">{ago(m.created_at)}</span></div>
                            <p>{m.body}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {viewOnly ? <p className="faint" style={{ margin: 0 }}>View only: reply to your contact at {agency} if something needs a change.</p> : <DecideForm token={token} approvalId={a.id} contactName={c.contact_name} />}
                  </div>
                </article>
              );
            })}
          </section>
        )}

        <section className="stack" style={{ gap: 12 }}>
          <h2 className="group-title">Files</h2>
          <Upload action={portalUploadAction} fields={{ token }} label={`Send files to ${c.agency_name}`} />
          <div className="file-grid">
            {files.map((f) => (
              <a key={f.id} href={fileUrl(f.id, true)} target="_blank" rel="noopener" className="card file-card lift">
                <FileThumb mime={f.mime} src={fileUrl(f.id, true)} size={48} />
                <div style={{ minWidth: 0 }}>
                  <strong className="ellipsis">{f.name}</strong>
                  <div className="faint">{f.from_client ? "You" : f.uploader_name} · {formatBytes(f.size_bytes)} · {ago(f.created_at)}</div>
                </div>
              </a>
            ))}
          </div>
        </section>

        {done.length > 0 && (
          <section className="stack" style={{ gap: 10 }}>
            <h2 className="group-title">History</h2>
            <div className="card">
              {done.map((a) => (
                <div key={a.id} className="row between history-row">
                  <span><strong>{a.title}</strong> <span className="faint">· {a.decided_by}, {ago(a.decided_at!)}</span></span>
                  <StatusBadge status={a.status} />
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
