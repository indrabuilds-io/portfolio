import Link from "next/link";
import { Icon } from "@p10/core/ui/icons.tsx";
import { DueChip, Initials, PriorityDot, labelColor } from "@/components/bits.tsx";
import type { Column, Task } from "@/lib/board.ts";
import {
  SORTS, addDays, barPosition, daysBetween, monthGrid, monthLabel, shiftMonth, sortTasks, timelineWindow, type SortKey,
} from "@/lib/views.ts";

type VTask = Task & { start_date: string };
type Ms = { id: string; name: string; due_date: string | null };
type Common = { tasks: VTask[]; columns: Column[]; taskHref: (id: string) => string };

const short = (d: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(d));

function Blocked({ t, done }: { t: VTask; done: boolean }) {
  return !done && t.blocked_by_open > 0 ? <span className="mini blocked"><Icon name="x" size={12} /> Blocked</span> : null;
}

// ---------- List ----------
export function ListView({ tasks, columns, taskHref, milestones, sort, sortHref }: Common & {
  milestones: Ms[]; sort: SortKey; sortHref: (s: SortKey) => string;
}) {
  const doneCols = new Set(columns.filter((c) => c.is_done).map((c) => c.id));
  const msName = new Map(milestones.map((m) => [m.id, m.name]));
  return (
    <div className="stack">
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <span className="faint" style={{ fontSize: 13 }}>Sort by</span>
        <nav className="tabs" aria-label="Sort tasks">
          {(Object.keys(SORTS) as SortKey[]).map((k) => (
            <Link key={k} href={sortHref(k)} aria-current={k === sort ? "true" : undefined}>{SORTS[k]}</Link>
          ))}
        </nav>
      </div>
      {columns.map((c) => {
        const list = sortTasks(tasks.filter((t) => t.column_id === c.id), sort);
        return (
          <section key={c.id} className="card" style={{ overflow: "hidden" }} aria-label={`List: ${c.name}`}>
            <h2 className="list-head">{c.name} <span className="faint">{list.length}</span></h2>
            {list.length === 0 ? <p className="faint list-empty">No tasks</p> : (
              <div className="table-wrap">
                <table className="table list-table">
                  <thead><tr><th>Task</th><th>Assignee</th><th>Due</th><th className="hide-sm">Milestone</th><th className="hide-sm">Labels</th></tr></thead>
                  <tbody>
                    {list.map((t) => (
                      <tr key={t.id} className={doneCols.has(t.column_id) ? "is-done" : ""}>
                        <td>
                          <span className="row" style={{ gap: 8 }}>
                            <PriorityDot priority={t.priority} />
                            <Link href={taskHref(t.id)} scroll={false} className="task-title">{t.title}</Link>
                            <Blocked t={t} done={doneCols.has(t.column_id)} />
                          </span>
                        </td>
                        <td>{t.assignee_name ? <span className="row" style={{ gap: 6 }}><Initials name={t.assignee_name} small />{t.assignee_name}</span> : <span className="faint">—</span>}</td>
                        <td><DueChip due={t.due_date} done={doneCols.has(t.column_id)} />{!t.due_date && <span className="faint">—</span>}</td>
                        <td className="hide-sm">{t.milestone_id ? msName.get(t.milestone_id) : <span className="faint">—</span>}</td>
                        <td className="hide-sm">{t.labels.map((l) => <span key={l} className={`label label-${labelColor(l)}`} style={{ marginRight: 4 }}>{l}</span>)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

// ---------- Calendar ----------
export function CalendarView({ tasks, columns, taskHref, month, monthHref, today, milestones }: Common & {
  month: string; monthHref: (m: string) => string; today: string; milestones: Ms[];
}) {
  const doneCols = new Set(columns.filter((c) => c.is_done).map((c) => c.id));
  const weeks = monthGrid(month);
  const undated = tasks.filter((t) => !t.due_date && !doneCols.has(t.column_id));
  return (
    <div className="stack">
      <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
        <h2 style={{ fontSize: 18 }}>{monthLabel(month)}</h2>
        <div className="row" style={{ gap: 6 }}>
          <Link href={monthHref(shiftMonth(month, -1))} className="btn btn-sm btn-icon" aria-label="Previous month"><Icon name="arrowLeft" size={14} /></Link>
          <Link href={monthHref(today.slice(0, 7))} className="btn btn-sm">Today</Link>
          <Link href={monthHref(shiftMonth(month, 1))} className="btn btn-sm btn-icon" aria-label="Next month"><Icon name="arrowRight" size={14} /></Link>
        </div>
      </div>
      <div className="card cal" role="grid" aria-label={`Calendar ${monthLabel(month)}`}>
        <div className="cal-row cal-dow" role="row">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} role="columnheader">{d}</span>)}
        </div>
        {weeks.map((w) => (
          <div key={w[0]!.date} className="cal-row" role="row">
            {w.map((d) => {
              const dayTasks = tasks.filter((t) => t.due_date === d.date);
              const dayMs = milestones.filter((m) => m.due_date === d.date);
              return (
                <div key={d.date} role="gridcell" aria-label={d.date}
                  className={`cal-cell ${d.inMonth ? "" : "out"} ${d.date === today ? "today" : ""}`}>
                  <span className="cal-num">{Number(d.date.slice(8))}</span>
                  {dayMs.map((m) => <span key={m.id} className="cal-ms" title="Milestone">◆ {m.name}</span>)}
                  {dayTasks.slice(0, 4).map((t) => {
                    const done = doneCols.has(t.column_id);
                    const late = !done && d.date < today;
                    return (
                      <Link key={t.id} href={taskHref(t.id)} scroll={false}
                        className={`cal-task prio-bg-${t.priority} ${done ? "done" : ""} ${late ? "late" : ""}`} title={t.title}>
                        {t.blocked_by_open > 0 && !done ? "Blocked · " : ""}{t.title}
                      </Link>
                    );
                  })}
                  {dayTasks.length > 4 && <span className="faint" style={{ fontSize: 11 }}>+{dayTasks.length - 4} more</span>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {undated.length > 0 && (
        <section className="card card-pad stack" style={{ gap: 6 }} aria-label="Open tasks without a due date">
          <h3 style={{ fontSize: 14 }}>No due date ({undated.length})</h3>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {undated.map((t) => <Link key={t.id} href={taskHref(t.id)} scroll={false} className="badge">{t.title}</Link>)}
          </div>
        </section>
      )}
    </div>
  );
}

// ---------- Timeline ----------
export function TimelineView({ tasks, columns, taskHref, milestones, today }: Common & { milestones: Ms[]; today: string }) {
  const doneCols = new Set(columns.filter((c) => c.is_done).map((c) => c.id));
  const dated = tasks.filter((t) => t.due_date);
  // A bar runs from when the task was created to its due date (or just the due day if created later).
  const span = (t: VTask) => ({ start: t.start_date <= t.due_date! ? t.start_date : t.due_date!, end: t.due_date! });
  const win = timelineWindow([...dated.map(span), ...milestones.filter((m) => m.due_date).map((m) => ({ start: m.due_date!, end: m.due_date! }))], today);
  const pct = (d: string) => (daysBetween(win.from, d) / win.days) * 100;
  const groups: { key: string; name: string; due: string | null; tasks: VTask[] }[] = [
    ...milestones.map((m) => ({ key: m.id, name: m.name, due: m.due_date, tasks: dated.filter((t) => t.milestone_id === m.id) })),
    { key: "none", name: "No milestone", due: null, tasks: dated.filter((t) => !t.milestone_id || !milestones.some((m) => m.id === t.milestone_id)) },
  ].filter((g) => g.tasks.length || g.key !== "none");
  const ticks: string[] = [];
  for (let d = win.from; d <= win.to; d = addDays(d, 7)) ticks.push(d);
  const undated = tasks.filter((t) => !t.due_date).length;

  return (
    <div className="card tl" aria-label="Timeline">
      <div className="tl-row tl-head">
        <span className="tl-name faint">Task</span>
        <div className="tl-track">
          {ticks.map((d) => <span key={d} className="tl-tick" style={{ left: `${pct(d)}%` }}>{short(d)}</span>)}
        </div>
      </div>
      {groups.map((g) => (
        <section key={g.key} aria-label={`Timeline: ${g.name}`}>
          <div className="tl-row tl-group">
            <strong className="tl-name">{g.name}</strong>
            <div className="tl-track">
              {g.due && <span className="tl-ms" style={{ left: `${pct(g.due)}%` }} title={`${g.name} due ${g.due}`}>◆ {short(g.due)}</span>}
            </div>
          </div>
          {g.tasks.length === 0 && <p className="faint tl-empty">No dated tasks yet</p>}
          {[...g.tasks].sort((a, b) => a.due_date!.localeCompare(b.due_date!)).map((t) => {
            const done = doneCols.has(t.column_id);
            const late = !done && t.due_date! < today;
            const pos = barPosition(span(t), win);
            return (
              <div key={t.id} className="tl-row">
                <Link href={taskHref(t.id)} scroll={false} className="tl-name task-title ellipsis" title={t.title}>{t.title}</Link>
                <div className="tl-track">
                  <span className="tl-today" style={{ left: `${pct(today)}%` }} aria-hidden="true" />
                  <span className={`tl-bar prio-bg-${t.priority} ${done ? "done" : ""} ${late ? "late" : ""} ${t.blocked_by_open > 0 && !done ? "blocked" : ""}`}
                    style={{ left: `${pos.left}%`, width: `${pos.width}%` }}
                    title={`${t.title}: ${short(span(t).start)} → ${short(t.due_date!)}${done ? " (done)" : late ? " (late)" : ""}`} />
                </div>
              </div>
            );
          })}
        </section>
      ))}
      <p className="faint tl-foot">
        Bars run from when a task was created to its due date. ◆ = milestone, vertical line = today.
        {undated ? ` ${undated} task${undated === 1 ? " has" : "s have"} no due date and ${undated === 1 ? "is" : "are"} not shown.` : ""}
      </p>
    </div>
  );
}
