import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Board } from "@/components/Board.tsx";
import { Initials } from "@/components/bits.tsx";
import { AddCheck, CheckItem, CommentForm, StatusSelect, TaskDetailsForm } from "@/components/task.tsx";
import { auth } from "@/lib/auth.ts";
import { getBoard, getTask, members, recentActivity } from "@/lib/board.ts";
import { projectMilestones, taskDeps } from "@/lib/plan.ts";
import { AddDependencyForm, MilestoneForm } from "@/components/plan-forms.tsx";
import { DueChip } from "@/components/bits.tsx";
import { CalendarView, ListView, TimelineView } from "@/components/views.tsx";
import { AttachForm, SaveTemplateForm } from "@/components/collab-forms.tsx";
import { listAttachments } from "@/lib/collab.ts";
import { riskCount } from "@/lib/report.ts";
import { DraftTasksPanel } from "@/components/report-forms.tsx";
import { mentionParts } from "@/lib/collab-rules.ts";
import { isSort, parseMonth } from "@/lib/views.ts";

const STATE_LABEL = { done: "Done", late: "Late", "at-risk": "At risk", "on-track": "On track", empty: "No tasks" };
import { addColumnAction, deleteAttachmentAction, deleteMilestoneAction, deleteTaskAction, removeDependencyAction } from "../../../actions.ts";
import { projectCycles, projectGoals, projectRules } from "@/lib/g7.ts";
import { CycleForm, GoalForm, RuleForm } from "@/components/g7-forms.tsx";
import { PRIORITIES } from "@/lib/schema.ts";
import { deleteCycleAction, deleteGoalAction, deleteRuleAction } from "../../../actions.ts";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ task?: string; view?: string; sort?: string; m?: string; cycle?: string }> };

const VIEWS = { board: "Board", list: "List", calendar: "Calendar", timeline: "Timeline" } as const;
type ViewKey = keyof typeof VIEWS;

export async function generateMetadata({ params }: Props) {
  const s = await auth.getSession();
  const b = s ? await getBoard(s.workspaceId, (await params).id) : null;
  return { title: b?.project.name ?? "Board" };
}

const ago = (d: Date) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

const GOAL_LABEL = { done: "Done", late: "Late", "at-risk": "At risk", "on-track": "On track", empty: "No tasks yet" } as const;

export default async function BoardPage({ params, searchParams }: Props) {
  const s = await auth.requireSession();
  const { id } = await params;
  const board = await getBoard(s.workspaceId, id);
  if (!board) notFound();
  const sp = await searchParams;
  const taskId = sp.task;
  const view: ViewKey = sp.view && sp.view in VIEWS ? (sp.view as ViewKey) : "board";
  const sort = isSort(sp.sort) ? sp.sort : "due";
  const today = new Date().toISOString().slice(0, 10);
  const month = parseMonth(sp.m, today);
  // Keep the current view (and its sort/month) in every link, so opening a task does not jump back to the board.
  const keep = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({
      ...(view !== "board" && { view }),
      ...(view === "list" && sort !== "due" && { sort }),
      ...(view === "calendar" && sp.m && { m: month }),
      ...(sp.cycle && { cycle: sp.cycle }),
      ...extra,
    });
    return q.size ? `/app/p/${id}?${q}` : `/app/p/${id}`;
  };
  const taskHref = (t: string) => keep({ task: t });
  const [team, open, activity, milestones, deps] = await Promise.all([
    members(s.workspaceId),
    taskId ? getTask(s.workspaceId, taskId) : null,
    recentActivity(s.workspaceId, id, 6),
    projectMilestones(s.workspaceId, id),
    taskId ? taskDeps(s.workspaceId, taskId) : null,
  ]);
  const [goals, cycles, rules] = await Promise.all([projectGoals(s.workspaceId, id), projectCycles(s.workspaceId, id), projectRules(s.workspaceId, id)]);
  // ?cycle=<id> shows only that cycle's tasks (in every view).
  const cycleId = cycles.some((c) => c.id === sp.cycle) ? sp.cycle! : "";
  if (cycleId) board.tasks = board.tasks.filter((t) => t.cycle_id === cycleId);
  const canEdit = s.role !== "viewer";
  const risky = await riskCount(s.workspaceId, id);
  const files = open ? await listAttachments(s.workspaceId, open.task.id) : [];
  const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);
  const doneCols = new Set(board.columns.filter((c) => c.is_done).map((c) => c.id));
  const blockedCount = board.tasks.filter((t) => t.blocked_by_open > 0 && !doneCols.has(t.column_id)).length;
  const depOptions = open && deps
    ? board.tasks
        .filter((t) => t.id !== open.task.id && !deps.blockedBy.some((b) => b.id === t.id))
        .map((t) => ({ id: t.id, title: t.title, group: board.columns.find((c) => c.id === t.column_id)?.name ?? "" }))
    : [];
  const done = board.tasks.filter((t) => board.columns.find((c) => c.id === t.column_id)?.is_done).length;
  const pct = board.tasks.length ? Math.round((done / board.tasks.length) * 100) : 0;
  const people = team.map((m) => ({ id: m.id, name: m.name }));

  return (
    <>
      <header className="page-head" style={{ alignItems: "center" }}>
        <div className="row" style={{ gap: 14 }}>
          <Link href="/app" className="btn btn-ghost btn-icon" aria-label="All projects"><Icon name="arrowLeft" /></Link>
          <span className="proj-dot" style={{ background: board.project.color }} />
          <div>
            <h1 className="page-title" style={{ fontSize: 24 }}>{board.project.name}</h1>
            <p className="faint">{board.project.description}</p>
          </div>
        </div>
        <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
          {blockedCount > 0 && <span className="badge badge-bad" title="Tasks waiting for unfinished work">{blockedCount} blocked</span>}
          <div style={{ width: 160 }}>
            <div className="row between faint" style={{ marginBottom: 4 }}><span>Progress</span><strong>{pct}%</strong></div>
            <div className="progress"><span style={{ width: `${pct}%` }} /></div>
          </div>
          <Link href={`/app/p/${id}/report`} className="btn btn-sm"><Icon name="grid" size={14} /> Report</Link>
          <details className="add-col">
            <summary className="btn btn-sm ai-btn"><Icon name="sparkles" size={14} /> Draft tasks</summary>
            <DraftTasksPanel projectId={board.project.id} />
          </details>
          <details className="add-col">
            <summary className="btn btn-sm"><Icon name="bolt" size={14} /> Automations{rules.length ? ` (${rules.length})` : ""}</summary>
            <div className="card card-pad stack add-col-pop rules-pop" style={{ gap: 10 }}>
              {rules.length === 0 ? <p className="faint" style={{ margin: 0 }}>No rules yet.</p> : (
                <ul className="rule-list" aria-label="Rules">
                  {rules.map((r) => (
                    <li key={r.id}><span>{r.text}</span>
                      {canEdit && <form action={deleteRuleAction}><input type="hidden" name="id" value={r.id} /><button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete rule: ${r.text}`}><Icon name="x" size={12} /></button></form>}
                    </li>
                  ))}
                </ul>
              )}
              {canEdit && <RuleForm projectId={board.project.id} columns={board.columns.map((c) => ({ id: c.id, name: c.name }))} people={team.filter((p) => p.role !== "viewer").map((p) => ({ id: p.id, name: p.name }))} priorities={PRIORITIES} />}
            </div>
          </details>
          <details className="add-col">
            <summary className="btn btn-sm">Save as template</summary>
            <SaveTemplateForm projectId={board.project.id} name={board.project.name} />
          </details>
          <details className="add-col">
            <summary className="btn btn-sm"><Icon name="plus" size={14} /> Column</summary>
            <form action={addColumnAction} className="card card-pad stack add-col-pop">
              <input type="hidden" name="projectId" value={board.project.id} />
              <input className="input" name="columnName" placeholder="e.g. Blocked" aria-label="New column name" required maxLength={40} />
              <SubmitButton className="btn btn-primary btn-sm">Add column</SubmitButton>
            </form>
          </details>
        </div>
      </header>

      {risky > 0 && (
        <Link href={`/app/p/${id}/report`} className="risk-banner">
          <Icon name="clock" size={15} />
          <span><strong>{risky} task{risky === 1 ? "" : "s"}</strong> may miss {risky === 1 ? "its" : "their"} deadline. See why in the report</span>
          <Icon name="arrowRight" size={14} />
        </Link>
      )}
      <section className="milestones" aria-label="Milestones">
        {milestones.map((m) => (
          <div key={m.id} className={`card ms ms-${m.health.state}`}>
            <div className="row between" style={{ gap: 8 }}>
              <strong className="ellipsis">{m.name}</strong>
              <span className="badge ms-badge">{STATE_LABEL[m.health.state]}</span>
            </div>
            <div className="progress"><span style={{ width: `${m.health.pct}%` }} /></div>
            <div className="row between faint" style={{ fontSize: 12.5, gap: 8 }}>
              <span>{m.health.done}/{m.health.total} done · {m.health.why}</span>
              <span className="row" style={{ gap: 4 }}>
                <DueChip due={m.due_date} done={m.health.state === "done"} />
                <form action={deleteMilestoneAction}>
                  <input type="hidden" name="id" value={m.id} />
                  <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete milestone ${m.name}`} title="Delete milestone (tasks stay)"><Icon name="x" size={12} /></button>
                </form>
              </span>
            </div>
          </div>
        ))}
        <details className="add-col">
          <summary className="btn btn-sm"><Icon name="plus" size={14} /> Milestone</summary>
          <MilestoneForm projectId={board.project.id} />
        </details>
      </section>

      <section className="g7-strip" aria-label="Goals and cycles">
        <div className="g7-pills" role="list" aria-label="Goals">
          <span className="g7-h">Goals</span>
          {goals.length === 0 && <span className="faint" style={{ fontSize: 13 }}>none yet</span>}
          {goals.map((g) => <span key={g.id} role="listitem" className={`g7-pill gh-${g.health.state}`} title={g.health.why}>{g.title} · {g.health.pct}%</span>)}
        </div>
        {cycles.length > 0 && (
          <nav className="cycle-chips" aria-label="Filter by cycle">
            <span className="g7-h">Cycle</span>
            <Link href={`/app/p/${id}${view !== "board" ? `?view=${view}` : ""}`} aria-current={!cycleId ? "true" : undefined}>All tasks</Link>
            {cycles.map((c) => (
              <Link key={c.id} href={`/app/p/${id}?${new URLSearchParams({ ...(view !== "board" && { view }), cycle: c.id })}`} aria-current={cycleId === c.id ? "true" : undefined}>
                {c.name} <span className="n">{c.done}/{c.total}</span>
              </Link>
            ))}
          </nav>
        )}
        <details className="g7-manage">
          <summary className="btn btn-ghost btn-sm">Manage goals and cycles</summary>
      <div className="g7-plan">
        <div className="g7-col">
          <h2 className="g7-h">Goals</h2>
          {goals.map((g) => (
            <div key={g.id} className={`card g7-card gh-${g.health.state}`}>
              <div className="row between" style={{ gap: 8 }}><strong className="ellipsis">{g.title}</strong><span className="badge">{GOAL_LABEL[g.health.state]}</span></div>
              <div className="progress"><span style={{ width: `${g.health.pct}%` }} /></div>
              <div className="row between faint" style={{ fontSize: 12.5, gap: 8 }}>
                <span>{g.health.done}/{g.health.total} done · {g.health.why}</span>
                <span className="row" style={{ gap: 4 }}>{g.target_date && <DueChip due={g.target_date} done={g.health.state === "done"} />}
                  {canEdit && <form action={deleteGoalAction}><input type="hidden" name="id" value={g.id} /><button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete goal ${g.title}`} title="Delete goal (tasks stay)"><Icon name="x" size={12} /></button></form>}</span>
              </div>
            </div>
          ))}
          {canEdit && <details className="add-col"><summary className="btn btn-sm"><Icon name="plus" size={14} /> Goal</summary><GoalForm projectId={board.project.id} /></details>}
        </div>
        <div className="g7-col">
          <h2 className="g7-h">Cycles</h2>
          {cycles.filter((c) => c.state === "active" || c.id === cycleId).map((c) => (
            <div key={c.id} className={`card g7-card ${c.pace.behind ? "gh-at-risk" : ""}`}>
              <div className="row between" style={{ gap: 8 }}><strong>{c.name}</strong><span className="badge">{c.state === "active" ? `${c.pace.daysLeft} days left` : c.state}</span></div>
              <div className="faint" style={{ fontSize: 12.5 }}>{c.starts_on} – {c.ends_on} · {c.pace.workPct}% of the work done, {c.pace.timePct}% of the time gone{c.pace.behind ? " · behind" : ""}</div>
              {canEdit && <form action={deleteCycleAction}><input type="hidden" name="id" value={c.id} /><button className="btn btn-ghost btn-sm" aria-label={`Delete cycle ${c.name}`}><Icon name="x" size={12} /> Delete cycle (tasks stay)</button></form>}
            </div>
          ))}
          {canEdit && <details className="add-col"><summary className="btn btn-sm"><Icon name="plus" size={14} /> Cycle</summary><CycleForm projectId={board.project.id} /></details>}
        </div>
      </div>
        </details>
      </section>

      <nav className="tabs view-tabs" aria-label="View">
        {(Object.keys(VIEWS) as ViewKey[]).map((k) => (
          <Link key={k} href={k === "board" ? `/app/p/${id}` : `/app/p/${id}?view=${k}`} aria-current={k === view ? "true" : undefined}>{VIEWS[k]}</Link>
        ))}
      </nav>

      {view === "board" && <Board projectId={board.project.id} columns={board.columns} tasks={board.tasks} members={people} />}
      {view === "list" && (
        <ListView tasks={board.tasks} columns={board.columns} taskHref={taskHref} milestones={milestones} sort={sort}
          sortHref={(k) => (k === "due" ? `/app/p/${id}?view=list` : `/app/p/${id}?view=list&sort=${k}`)} />
      )}
      {view === "calendar" && (
        <CalendarView tasks={board.tasks} columns={board.columns} taskHref={taskHref} month={month} today={today} milestones={milestones}
          monthHref={(m) => `/app/p/${id}?view=calendar&m=${m}`} />
      )}
      {view === "timeline" && <TimelineView tasks={board.tasks} columns={board.columns} taskHref={taskHref} milestones={milestones} today={today} />}

      {activity.length > 0 && (
        <section className="card card-pad stack" style={{ marginTop: 20, gap: 8 }}>
          <h2 style={{ fontSize: 15 }}>Recent activity</h2>
          {activity.map((a, i) => (
            <p key={i} className="muted" style={{ fontSize: 14 }}>
              <strong style={{ color: "var(--text)" }}>{a.user_name}</strong> {a.text} <span className="faint">· {ago(a.created_at)}</span>
            </p>
          ))}
        </section>
      )}

      {open && (
        <>
          <Link href={keep()} scroll={false} className="scrim" aria-label="Close task" />
          <aside className="drawer card" aria-label="Task details" role="dialog">
            <div className="row between">
              <StatusSelect taskId={open.task.id} columnId={open.task.column_id} columns={board.columns} />
              <Link href={keep()} scroll={false} className="btn btn-ghost btn-icon" aria-label="Close"><Icon name="x" /></Link>
            </div>
            <TaskDetailsForm task={open.task} members={people} milestones={milestones.map((m) => ({ id: m.id, name: m.name }))} goals={goals.map((g) => ({ id: g.id, title: g.title }))} cycles={cycles.map((c) => ({ id: c.id, name: c.name }))} />

            {deps && (
              <section className="stack" style={{ gap: 8 }} aria-label="Dependencies">
                <h3 style={{ fontSize: 15 }}>Blocked by</h3>
                {deps.blockedBy.length === 0 && <p className="faint" style={{ fontSize: 13 }}>Nothing. This task can start any time.</p>}
                <ul className="checks">
                  {deps.blockedBy.map((b) => (
                    <li key={b.id} className="check-item">
                      <span className={`badge ${b.done ? "badge-ok" : "badge-bad"}`}>{b.done ? "Done" : "Open"}</span>
                      <Link href={taskHref(b.id)} scroll={false} className={b.done ? "struck" : ""}>{b.title}</Link>
                      <form action={removeDependencyAction} style={{ marginLeft: "auto" }}>
                        <input type="hidden" name="taskId" value={open.task.id} />
                        <input type="hidden" name="blockedBy" value={b.id} />
                        <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove blocker “${b.title}”`}><Icon name="x" size={13} /></button>
                      </form>
                    </li>
                  ))}
                </ul>
                <AddDependencyForm taskId={open.task.id} options={depOptions} />
                {deps.blocking.length > 0 && (
                  <p className="faint" style={{ fontSize: 13 }}>
                    Blocking: {deps.blocking.map((b, i) => (
                      <span key={b.id}>{i > 0 && ", "}<Link href={taskHref(b.id)} scroll={false} className="link-accent">{b.title}</Link></span>
                    ))}
                  </p>
                )}
              </section>
            )}

            <section className="stack" style={{ gap: 8 }}>
              <div className="row between">
                <h3 style={{ fontSize: 15 }}>Checklist</h3>
                {open.checks.length > 0 && <span className="faint">{open.checks.filter((c) => c.done).length}/{open.checks.length}</span>}
              </div>
              {open.checks.length > 0 && (
                <div className="progress"><span style={{ width: `${(open.checks.filter((c) => c.done).length / open.checks.length) * 100}%` }} /></div>
              )}
              <ul className="checks">
                {open.checks.map((c) => <CheckItem key={c.id} id={c.id} text={c.text} done={c.done} />)}
              </ul>
              <AddCheck taskId={open.task.id} />
            </section>

            <section className="stack" style={{ gap: 8 }} aria-label="Attachments">
              <h3 style={{ fontSize: 15 }}>Files {files.length > 0 && <span className="faint">{files.length}</span>}</h3>
              {files.length > 0 && (
                <ul className="files">
                  {files.map((f) => (
                    <li key={f.id} className="file-chip">
                      <a href={`/api/files/${f.id}?inline=1`} target="_blank" rel="noreferrer" className="row" style={{ gap: 8, minWidth: 0 }}>
                        {f.mime.startsWith("image/")
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={`/api/files/${f.id}?inline=1`} alt="" />
                          : <Icon name="file" size={15} />}
                        <span className="file-name">{f.name}</span>
                        <span className="faint">{kb(f.size_bytes)}</span>
                      </a>
                      <form action={deleteAttachmentAction}>
                        <input type="hidden" name="id" value={f.id} />
                        <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove file ${f.name}`}><Icon name="x" size={12} /></button>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
              <AttachForm taskId={open.task.id} />
            </section>

            <section className="stack" style={{ gap: 10 }}>
              <h3 style={{ fontSize: 15 }}>Comments</h3>
              {open.comments.map((c) => (
                <div key={c.id} className="comment">
                  <Initials name={c.author_name} small />
                  <div>
                    <div><strong>{c.author_name}</strong> <span className="faint">· {ago(c.created_at)}</span></div>
                    <p style={{ whiteSpace: "pre-wrap" }}>
                      {mentionParts(c.body, people).map((p, i) => (p.mention ? <mark key={i} className="mention">{p.text}</mark> : <span key={i}>{p.text}</span>))}
                    </p>
                  </div>
                </div>
              ))}
              <CommentForm taskId={open.task.id} />
            </section>

            <form action={deleteTaskAction}>
              <input type="hidden" name="taskId" value={open.task.id} />
              <SubmitButton className="btn btn-ghost btn-danger btn-sm" pending="Deleting…"><Icon name="trash" size={14} /> Delete task</SubmitButton>
            </form>
          </aside>
        </>
      )}
    </>
  );
}
