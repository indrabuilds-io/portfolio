import { myRatings } from "@p10/core/ai-feedback.ts";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Empty } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { FileThumb, StatusBadge, ago, dueText, initials } from "@/components/bits.tsx";
import { CopyLink, NewApprovalForm, Upload } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { formatBytes } from "@/lib/filetype.ts";
import { clientActivity, clientApprovals, clientFiles, getClient } from "@/lib/portal.ts";
import {
  agencyUploadAction, deleteFileAction, deleteMilestoneAction, deleteRequestAction, deleteTaskAction, markRemindedAction,
  regenerateLinkAction, setExpiryAction, toggleMilestoneAction,
} from "../../../actions.ts";
import { CopyText, MilestoneForm, RequestForm, SummaryCard, TaskForm } from "@/components/hub-forms.tsx";
import { canUseAi, hubFor, summaryFor } from "@/lib/hub-data.ts";
import { EXPIRY, REQUEST_TEMPLATES, expiryState, needsReminder, progress, reminderMessage } from "@/lib/hub.ts";
import { AccessForm, ProjectForm } from "@/components/g8-forms.tsx";
import { accessFor, listProjects, setupState } from "@/lib/g8.ts";
import { KITS, canManageAccess, setupSteps } from "@/lib/g8-rules.ts";
import { projectStatusAction } from "../../../actions.ts";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; p?: string }> };

export async function generateMetadata({ params }: Props) {
  const s = await auth.getSession();
  const c = s ? await getClient(s.workspaceId, (await params).id) : null;
  return { title: c?.name ?? "Client" };
}

export default async function ClientPage({ params, searchParams }: Props) {
  const s = await auth.requireSession();
  const c = await getClient(s.workspaceId, (await params).id);
  if (!c) notFound();
  const sp = await searchParams;
  const tab = sp.tab ?? "progress";
  const [allApprovals, allFiles, activity, allHub, summary, projects, setup, access] = await Promise.all([
    clientApprovals(c.id), clientFiles(c.id), clientActivity(c.id), hubFor(c.id), summaryFor(s.workspaceId, c.id),
    listProjects(c.id), setupState(s.workspaceId, c.id), accessFor(s.workspaceId, c.id),
  ]);
  // G8: one client, several projects. Picking a project filters every list and files new items under it.
  const project = projects.find((x) => x.id === sp.p) ?? null;
  const pid = project?.id ?? null;
  const inP = <T,>(xs: T[]) => (pid ? xs.filter((x) => (x as { project_id?: string | null }).project_id === pid) : xs);
  const approvals = inP(allApprovals);
  const files = inP(allFiles);
  const hub = { milestones: inP(allHub.milestones), requests: inP(allHub.requests), tasks: inP(allHub.tasks) };
  const setupLeft = setup ? setupSteps(setup) : null;
  const q = (t: string, p: string | null = pid) => `?tab=${t}${p ? `&p=${p}` : ""}`;
  const today = new Date().toISOString().slice(0, 10);
  const prog = progress(hub.milestones, today);
  const exp = expiryState(c.portal_expires_at);
  const nudge = (approvals as (typeof approvals[number] & { reminded_at: Date | null })[]).filter((a) => needsReminder(a));
  const fmtDay = (d: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(d));
  const h = await headers();
  const portal = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/portal/${c.portal_token}`;
  const reminder = nudge.length ? reminderMessage(c.contact_name, s.name, nudge, portal) : "";
  const tabs = [
    ["progress", `Progress (${prog.pct}%)`],
    ["approvals", `Approvals (${approvals.length})`],
    ["files", `Files (${files.length})`],
    ["activity", "Activity"],
    ["access", access.restricted ? "Access (restricted)" : "Access"],
  ];

  return (
    <>
      <div className="row between" style={{ marginBottom: 20, flexWrap: "wrap", gap: 16 }}>
        <div className="row" style={{ gap: 14 }}>
          <Link href="/app" className="btn btn-ghost btn-icon" aria-label="All clients"><Icon name="arrowLeft" /></Link>
          <span className="client-logo lg" style={{ background: c.color }}>{initials(c.name)}</span>
          <div>
            <h1 className="page-title" style={{ fontSize: 26 }}>{c.name}</h1>
            <p className="faint">{c.contact_name} · {c.contact_email}</p>
          </div>
        </div>
        <a href={`/portal/${c.portal_token}`} target="_blank" rel="noopener" className="btn">
          <Icon name="eye" size={16} /> View as client
        </a>
      </div>

      <section className="card card-pad stack share" style={{ marginBottom: 18, gap: 10 }}>
        <div className="row between" style={{ flexWrap: "wrap" }}>
          <div>
            <h2 style={{ fontSize: 15 }}>Client portal link</h2>
            <p className="faint">Send this to {c.contact_name.split(" ")[0]}. No account needed. Anyone with the link can open this space.</p>
          </div>
          <form action={regenerateLinkAction}>
            <input type="hidden" name="clientId" value={c.id} />
            <SubmitButton className="btn btn-ghost btn-sm" pending="Making…"><Icon name="shield" size={14} /> New link (old one stops working)</SubmitButton>
          </form>
        </div>
        <CopyLink url={portal} />
        <form action={setExpiryAction} className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <input type="hidden" name="clientId" value={c.id} />
          <label className="row faint" style={{ gap: 8, fontSize: 13 }}>Link expires after
            <select className="select" name="expiry" aria-label="Link expires after" defaultValue={c.portal_expiry_days ? String(c.portal_expiry_days) : "never"} style={{ width: "auto", height: 34 }}>
              {Object.entries(EXPIRY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></label>
          <SubmitButton className="btn btn-sm" pending="Saving…">Save</SubmitButton>
          <span className={`badge ${exp.expired ? "badge-bad" : ""}`} role="status">
            {exp.expired ? "Expired: make a new link" : exp.daysLeft === null ? "Never expires" : `Expires in ${exp.daysLeft} day${exp.daysLeft === 1 ? "" : "s"}`}
          </span>
        </form>
      </section>

      {setupLeft && setupLeft.done < setupLeft.total && setupLeft.next !== "welcome" && (
        <Link href={`/app/c/${c.id}/setup`} className="card card-pad row between setup-banner" style={{ marginBottom: 14, gap: 10 }}>
          <span><strong>Finish setting up {c.name}</strong> <span className="faint">· {setupLeft.done} of {setupLeft.total} steps done</span></span>
          <Icon name="arrowRight" size={16} />
        </Link>
      )}

      <nav className="project-bar" aria-label="Projects">
        <Link href={q(tab, null)} aria-current={!pid}>All projects</Link>
        {projects.map((p) => (
          <Link key={p.id} href={q(tab, p.id)} aria-current={pid === p.id} className={p.status === "done" ? "done" : ""}>
            {p.name}{p.milestones > 0 && <span className="faint"> · {Math.round((p.milestones_done / p.milestones) * 100)}%</span>}
          </Link>
        ))}
        <details className="pop">
          <summary className="btn btn-ghost btn-sm"><Icon name="plus" size={14} /> New project</summary>
          <div className="card card-pad pop-body" style={{ width: 360 }}>
            <ProjectForm clientId={c.id} kits={Object.entries(KITS).map(([key, k]) => ({ key, name: k.name, detail: k.milestones.length ? `${k.milestones.length} milestones, asks for ${k.requests.length} files` : "Start empty" }))} />
          </div>
        </details>
      </nav>
      {project && (
        <div className="row faint" style={{ gap: 8, margin: "-4px 0 12px", fontSize: 13, flexWrap: "wrap" }} role="status">
          Showing {project.name} only. New items you add here go into this project.
          <form action={projectStatusAction}>
            <input type="hidden" name="id" value={project.id} /><input type="hidden" name="status" value={project.status === "done" ? "active" : "done"} />
            <button className="btn btn-ghost btn-sm">{project.status === "done" ? "Reopen project" : "Mark project finished"}</button>
          </form>
        </div>
      )}

      <nav className="tabs" aria-label="Sections" style={{ marginBottom: 16 }}>
        {tabs.map(([key, label]) => (
          <Link key={key} href={q(key!)} aria-current={tab === key}>{label}</Link>
        ))}
      </nav>

      {tab === "access" && (
        <section className="card card-pad" aria-label="Who can see this client">
          <AccessForm clientId={c.id} restricted={access.restricted} canApprove={access.canApprove} members={access.members} canManage={canManageAccess(s.role)} />
        </section>
      )}

      {tab === "progress" && (
        <div className="stack" style={{ gap: 16 }}>
          <SummaryCard clientId={c.id} builtIn={summary ?? ""} canUseAi={canUseAi()} rating={(await myRatings(s, "activity_summary", [`c-${c.id}`]))[`activity_summary:c-${c.id}`] ?? 0} />
          <div className="grid split">
            <section className="card card-pad stack" aria-label="Milestones">
              <div className="row between" style={{ gap: 8 }}>
                <h2 style={{ fontSize: 16 }}>Milestones</h2>
                <span className="faint">{prog.done} of {prog.total} done{prog.late ? ` · ${prog.late} late` : ""}</span>
              </div>
              <div className="progress"><span style={{ width: `${prog.pct}%` }} /></div>
              <ul className="ms-list">
                {hub.milestones.map((m) => (
                  <li key={m.id} className={m.done_at ? "done" : m.due_date && m.due_date < today ? "late" : ""}>
                    <form action={toggleMilestoneAction}><input type="hidden" name="id" value={m.id} />
                      <button className={`tick ${m.done_at ? "on" : ""}`} role="checkbox" aria-checked={!!m.done_at} aria-label={m.title}>{m.done_at && <Icon name="check" size={12} />}</button></form>
                    <span style={{ flex: 1 }}>{m.title}</span>
                    {m.due_date && <span className="faint" style={{ fontSize: 13 }}>{fmtDay(m.due_date)}</span>}
                    <form action={deleteMilestoneAction}><input type="hidden" name="id" value={m.id} />
                      <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete milestone ${m.title}`}><Icon name="x" size={12} /></button></form>
                  </li>
                ))}
              </ul>
              <MilestoneForm clientId={c.id} projectId={pid} />
              <p className="faint" style={{ fontSize: 12 }}>The client sees these milestones and the progress bar on their portal.</p>
            </section>
            <div className="stack" style={{ gap: 16 }}>
              <section className="card card-pad stack" aria-label="File requests">
                <h2 style={{ fontSize: 16 }}>Files you asked for</h2>
                {hub.requests.length === 0 && <p className="faint" style={{ fontSize: 13, margin: 0 }}>Nothing requested yet.</p>}
                <ul className="req-list">
                  {hub.requests.map((r) => (
                    <li key={r.id}>
                      <span style={{ flex: 1, minWidth: 0 }}><strong>{r.title}</strong>{r.due_date && !r.received_at && <span className="faint"> · by {fmtDay(r.due_date)}</span>}</span>
                      {r.received_at
                        ? <a href={`/api/files/${r.file_id}?inline=1`} target="_blank" rel="noopener" className="badge badge-ok"><Icon name="check" size={12} /> Received</a>
                        : <span className="badge badge-warn">Waiting</span>}
                      <form action={deleteRequestAction}><input type="hidden" name="id" value={r.id} />
                        <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete request ${r.title}`}><Icon name="x" size={12} /></button></form>
                    </li>
                  ))}
                </ul>
                <RequestForm clientId={c.id} projectId={pid} templates={Object.entries(REQUEST_TEMPLATES).map(([key, t]) => ({ key, name: t.name, count: t.items.length }))} />
              </section>
              <section className="card card-pad stack" aria-label="Client tasks">
                <h2 style={{ fontSize: 16 }}>Tasks for the client</h2>
                <ul className="req-list">
                  {hub.tasks.map((t) => (
                    <li key={t.id}>
                      <span style={{ flex: 1 }} className={t.done_at ? "struck" : ""}>{t.title}</span>
                      {t.done_at ? <span className="badge badge-ok">Done by {t.done_by}</span> : t.due_date ? <span className="faint" style={{ fontSize: 13 }}>{fmtDay(t.due_date)}</span> : null}
                      <form action={deleteTaskAction}><input type="hidden" name="id" value={t.id} />
                        <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete task ${t.title}`}><Icon name="x" size={12} /></button></form>
                    </li>
                  ))}
                </ul>
                <TaskForm clientId={c.id} projectId={pid} />
              </section>
            </div>
          </div>
        </div>
      )}

      {tab === "approvals" && nudge.length > 0 && (
        <section className="card card-pad stack nudge" aria-label="Reminder" style={{ marginBottom: 16 }}>
          <h2 style={{ fontSize: 15 }} className="row"><Icon name="clock" size={15} /> {nudge.length} approval{nudge.length === 1 ? " needs" : "s need"} a nudge</h2>
          <textarea className="textarea" readOnly rows={8} value={reminder} aria-label="Reminder message" />
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <CopyText text={reminder} label="Copy message" />
            <a className="btn btn-sm" href={`mailto:${c.contact_email}?subject=${encodeURIComponent("Reminder: items waiting for your approval")}&body=${encodeURIComponent(reminder)}`}>
              <Icon name="mail" size={14} /> Open in my email</a>
            <form action={markRemindedAction}>
              <input type="hidden" name="clientId" value={c.id} />
              {nudge.map((a) => <input key={a.id} type="hidden" name="approvalId" value={a.id} />)}
              <SubmitButton className="btn btn-primary btn-sm" pending="Saving…">I sent it</SubmitButton>
            </form>
          </div>
          <p className="faint" style={{ fontSize: 12, margin: 0 }}>You send it from your own email. ClientSpace records it so you don&apos;t nudge twice in two days.</p>
        </section>
      )}

      {tab === "approvals" && (
        <div className="grid split">
          <div className="stack">
            {approvals.length === 0 && <div className="card"><Empty icon="check" title="No approvals yet" sub="Send your first design or document for approval." /></div>}
            {approvals.map((a) => {
              const due = a.status === "pending" ? dueText(a.due_date) : null;
              return (
                <Link key={a.id} href={`/app/c/${c.id}/a/${a.id}`} className="card approval-row lift">
                  {a.file_id && a.file_mime ? <FileThumb mime={a.file_mime} src={`/api/files/${a.file_id}?inline=1`} size={56} /> : <span className="thumb tile-txt" style={{ width: 56, height: 56 }}>—</span>}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <strong>{a.title}</strong>
                      {a.version > 1 && <span className="badge">v{a.version}</span>}
                    </div>
                    <p className="faint" style={{ marginTop: 2 }}>
                      {a.status === "pending" ? `Sent ${ago(a.created_at)}` : `${a.decided_by} · ${ago(a.decided_at!)}`}
                      {a.comments > 0 && ` · ${a.comments} comment${a.comments > 1 ? "s" : ""}`}
                    </p>
                  </div>
                  <div className="stack" style={{ gap: 6, justifyItems: "end" }}>
                    <StatusBadge status={a.status} />
                    {due && <span className={`faint ${due.late ? "late" : ""}`}>{due.text}</span>}
                  </div>
                </Link>
              );
            })}
          </div>
          <section className="card card-pad stack" style={{ alignSelf: "start" }}>
            <h2 style={{ fontSize: 16 }}>Ask for approval</h2>
            <NewApprovalForm clientId={c.id} projectId={pid} files={files.map((f) => ({ id: f.id, name: f.name }))} />
          </section>
        </div>
      )}

      {tab === "files" && (
        <div className="stack">
          <Upload action={agencyUploadAction} fields={pid ? { clientId: c.id, projectId: pid } : { clientId: c.id }} />
          <div className="card">
            {files.length === 0 ? (
              <Empty icon="folder" title="No files yet" />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>File</th><th className="hide-sm">From</th><th className="hide-sm">Size</th><th className="hide-sm">Added</th><th /></tr></thead>
                  <tbody>
                    {files.map((f) => (
                      <tr key={f.id}>
                        <td>
                          <a href={`/api/files/${f.id}?inline=1`} target="_blank" rel="noopener" className="row" style={{ gap: 12 }}>
                            <FileThumb mime={f.mime} src={`/api/files/${f.id}?inline=1`} />
                            <strong>{f.name}</strong>
                          </a>
                        </td>
                        <td className="hide-sm">
                          {f.from_client ? <span className="badge badge-accent">{f.uploader_name} (client)</span> : <span className="muted">{f.uploader_name}</span>}
                        </td>
                        <td className="hide-sm muted">{formatBytes(f.size_bytes)}</td>
                        <td className="hide-sm muted">{ago(f.created_at)}</td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <a href={`/api/files/${f.id}`} className="btn btn-ghost btn-sm" aria-label={`Download ${f.name}`}><Icon name="download" size={14} /></a>
                          <form action={deleteFileAction} style={{ display: "inline" }}>
                            <input type="hidden" name="fileId" value={f.id} />
                            <button className="btn btn-ghost btn-sm btn-danger" aria-label={`Delete ${f.name}`}><Icon name="trash" size={14} /></button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "activity" && (
        <div className="card">
          <ul className="timeline">
            {activity.map((a, i) => (
              <li key={i}>
                <span className={`tl-dot ${a.from_client ? "client" : ""}`} />
                <div><strong>{a.actor}</strong>{a.from_client && <span className="badge badge-accent" style={{ marginLeft: 6 }}>client</span>} {a.text}</div>
                <span className="faint">{ago(a.created_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
