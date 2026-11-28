"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";
import { createTaskAction, moveTaskAction, renameColumnAction } from "@/app/actions.ts";
import type { Column, Task } from "@/lib/board.ts";
import { DueChip, Initials, PriorityDot, labelColor } from "./bits.tsx";

type Member = { id: string; name: string };

/**
 * Kanban board with drag and drop (desktop) and a "Move to" menu on every card (keyboard, touch).
 * The board updates at once; the server confirms in the background.
 */
export function Board({ projectId, columns, tasks: initial, members }: {
  projectId: string; columns: Column[]; tasks: Task[]; members: Member[];
}) {
  const router = useRouter();
  const [tasks, setTasks] = useState(initial);
  const [, start] = useTransition();
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ col: string; before: string | null } | null>(null);
  const [q, setQ] = useState("");
  const [who, setWho] = useState<string | null>(null);
  const [error, setError] = useState("");

  // Server data wins whenever it changes (after refresh or someone else's edit).
  useEffect(() => setTasks(initial), [initial]);

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return tasks.filter(
      (t) =>
        (!who || (who === "none" ? !t.assignee_id : t.assignee_id === who)) &&
        (!s || t.title.toLowerCase().includes(s) || t.labels.some((l) => l.includes(s))),
    );
  }, [tasks, q, who]);

  function move(taskId: string, colId: string, beforeId: string | null) {
    const before = beforeId === taskId ? null : beforeId;
    setTasks((all) => {
      const moving = all.find((t) => t.id === taskId);
      if (!moving) return all;
      const rest = all.filter((t) => t.id !== taskId);
      const inCol = rest.filter((t) => t.column_id === colId).sort((a, b) => a.position - b.position);
      const idx = before ? inCol.findIndex((t) => t.id === before) : -1;
      const prev = idx > 0 ? inCol[idx - 1]!.position : idx === 0 ? inCol[0]!.position - 1000 : (inCol.at(-1)?.position ?? 0);
      const next = idx >= 0 ? inCol[idx]!.position : prev + 2000;
      return [...rest, { ...moving, column_id: colId, position: (prev + next) / 2 }];
    });
    start(async () => {
      const r = await moveTaskAction(taskId, colId, before);
      if (r && "error" in r) {
        setError(r.error ?? "Could not move the task.");
        setTasks(initial);
      }
      router.refresh();
    });
  }

  function beforeFromPointer(e: React.DragEvent, colId: string): string | null {
    const cards = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[data-task]")];
    for (const c of cards) {
      const r = c.getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2 && c.dataset.task !== drag) return c.dataset.task!;
    }
    void colId;
    return null;
  }

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        <div className="search-box">
          <Icon name="search" />
          <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter tasks or labels" aria-label="Filter tasks" />
        </div>
        <div className="row avatars" role="group" aria-label="Filter by person" style={{ gap: 4 }}>
          {members.map((m) => (
            <button key={m.id} type="button" className="avatar-btn" aria-pressed={who === m.id} title={m.name}
              onClick={() => setWho(who === m.id ? null : m.id)}>
              <Initials name={m.name} />
            </button>
          ))}
          <button type="button" className="btn btn-sm btn-ghost" aria-pressed={who === "none"} onClick={() => setWho(who === "none" ? null : "none")}>
            Unassigned
          </button>
          {(who || q) && <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setWho(null); setQ(""); }}><Icon name="x" size={14} /> Clear</button>}
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="board" aria-label="Board">
        {columns.map((col) => {
          const colTasks = visible.filter((t) => t.column_id === col.id).sort((a, b) => a.position - b.position);
          const total = tasks.filter((t) => t.column_id === col.id).length;
          return (
            <section
              key={col.id}
              className={`col ${drop?.col === col.id ? "is-over" : ""}`}
              aria-label={col.name}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                const before = beforeFromPointer(e, col.id);
                if (drop?.col !== col.id || drop.before !== before) setDrop({ col: col.id, before });
              }}
              onDragLeave={(e) => {
                if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDrop(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/plain") || drag;
                if (id) move(id, col.id, beforeFromPointer(e, col.id));
                setDrag(null);
                setDrop(null);
              }}
            >
              <header className="col-head">
                <ColumnName id={col.id} name={col.name} />
                {col.is_done && <Icon name="check" size={14} />}
                <span className="col-count">{total}</span>
              </header>
              <div className="col-body">
                {colTasks.map((t) => (
                  <div key={t.id}>
                    {drop?.col === col.id && drop.before === t.id && drag !== t.id && <div className="drop-line" />}
                    <article
                      data-task={t.id}
                      className={`card task ${drag === t.id ? "is-dragging" : ""} ${col.is_done ? "is-done" : ""}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", t.id);
                        e.dataTransfer.effectAllowed = "move";
                        setDrag(t.id);
                      }}
                      onDragEnd={() => {
                        setDrag(null);
                        setDrop(null);
                      }}
                    >
                      <Link href={`/app/p/${projectId}?task=${t.id}`} scroll={false} className="task-title">{t.title}</Link>
                      {t.labels.length > 0 && (
                        <div className="row" style={{ gap: 4, flexWrap: "wrap" }}>
                          {t.labels.map((l) => <span key={l} className={`label label-${labelColor(l)}`}>{l}</span>)}
                        </div>
                      )}
                      <div className="row between">
                        <div className="row" style={{ gap: 8 }}>
                          <PriorityDot priority={t.priority} />
                          <DueChip due={t.due_date} done={col.is_done} />
                          {!col.is_done && t.blocked_by_open > 0 && (
                            <span className="mini blocked" title={`Waiting for ${t.blocked_by_open} unfinished task${t.blocked_by_open === 1 ? "" : "s"}`}>
                              <Icon name="x" size={12} /> Blocked
                            </span>
                          )}
                          {t.checks_total > 0 && (
                            <span className={`mini ${t.checks_done === t.checks_total ? "ok" : ""}`} title="Checklist">
                              <Icon name="check" size={12} /> {t.checks_done}/{t.checks_total}
                            </span>
                          )}
                          {t.comments > 0 && <span className="mini" title="Comments"><Icon name="chat" size={12} /> {t.comments}</span>}
                          {t.files > 0 && <span className="mini" title="Attachments"><Icon name="file" size={12} /> {t.files}</span>}
                          {t.repeat !== "none" && <span className="mini" title={`Repeats ${t.repeat}`} aria-label={`Repeats ${t.repeat}`}><Icon name="clock" size={12} /> ↻</span>}
                        </div>
                        <div className="row" style={{ gap: 4 }}>
                          <select className="move" aria-label={`Move “${t.title}” to`} value={t.column_id}
                            onChange={(e) => move(t.id, e.target.value, null)}>
                            {columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                          {t.assignee_name && <Initials name={t.assignee_name} small />}
                        </div>
                      </div>
                    </article>
                  </div>
                ))}
                {drop?.col === col.id && drop.before === null && <div className="drop-line" />}
                {colTasks.length === 0 && !drop && <p className="col-empty">{total ? "No matching tasks" : "Drop tasks here"}</p>}
              </div>
              <QuickAdd columnId={col.id} columnName={col.name} onAdded={() => router.refresh()} />
            </section>
          );
        })}
      </div>
    </div>
  );
}


function QuickAdd({ columnId, columnName, onAdded }: { columnId: string; columnName: string; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  if (!open)
    return (
      <button type="button" className="add-task" onClick={() => setOpen(true)}>
        <Icon name="plus" size={15} /> Add task
      </button>
    );
  return (
    <form
      className="quick-add"
      onSubmit={(e) => {
        e.preventDefault();
        const title = input.current?.value ?? "";
        start(async () => {
          const r = await createTaskAction(columnId, title);
          if ("error" in r) return setErr(r.error ?? "Could not add the task.");
          setErr("");
          if (input.current) input.current.value = "";
          onAdded();
        });
      }}
    >
      <input ref={input} className="input" autoFocus placeholder="Task title" aria-label={`New task in ${columnName}`} maxLength={200}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)} />
      {err && <p className="form-error">{err}</p>}
      <div className="row" style={{ gap: 6 }}>
        <button className="btn btn-primary btn-sm" disabled={busy}>Add</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

function ColumnName({ id, name }: { id: string; name: string }) {
  const [editing, setEditing] = useState(false);
  const [, start] = useTransition();
  const router = useRouter();
  if (!editing)
    return (
      <button type="button" className="col-name" onClick={() => setEditing(true)} title="Rename column">{name}</button>
    );
  return (
    <input
      className="input col-rename"
      defaultValue={name}
      autoFocus
      aria-label="Column name"
      maxLength={40}
      onBlur={(e) => {
        const v = e.target.value.trim();
        setEditing(false);
        if (v && v !== name) start(async () => { await renameColumnAction(id, v); router.refresh(); });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setEditing(false);
      }}
    />
  );
}
