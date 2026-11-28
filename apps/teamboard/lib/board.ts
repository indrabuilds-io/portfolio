import "server-only";
import { sql } from "@p10/core/db.ts";
import { PRIORITIES, type Priority } from "./schema.ts";
import { DEFAULT_COLUMNS } from "./seed.ts";
import { isRepeat, nextDue, type Repeat, type Template } from "./collab-rules.ts";
import { notify, notifyMentions } from "./collab.ts";
import { notifyRuleAssignment, ownGoalAndCycle, runRules } from "./g7.ts";

/**
 * Board data. Every query is scoped to the signed-in workspace.
 * Rule: inside sql().begin(tx => …) only `tx` is used (see packages/core/src/db.ts).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);
type U = { id: string; name: string };

export type Project = {
  id: string; name: string; description: string; color: string; created_at: Date;
  total: number; done: number; overdue: number; members: string[];
};
export type Column = { id: string; name: string; position: number; is_done: boolean };
export type Task = {
  id: string; project_id: string; column_id: string; title: string; description: string;
  assignee_id: string | null; assignee_name: string | null; due_date: string | null; priority: Priority;
  labels: string[]; position: number; completed_at: Date | null; comments: number; checks_total: number; checks_done: number;
  milestone_id: string | null; goal_id: string | null; cycle_id: string | null; blocked_by_open: number; start_date: string; repeat: Repeat; files: number;
};

export async function listProjects(ws: string): Promise<Project[]> {
  const rows = await sql()`
    select p.id, p.name, p.description, p.color, p.created_at,
      count(t.id)::int as total,
      count(t.id) filter (where c.is_done)::int as done,
      count(t.id) filter (where not c.is_done and t.due_date < current_date)::int as overdue,
      coalesce(array_agg(distinct u.name) filter (where u.name is not null), '{}') as members
    from tb_projects p
    left join tb_tasks t on t.project_id = p.id
    left join tb_columns c on c.id = t.column_id
    left join core_users u on u.id = t.assignee_id
    where p.workspace_id = ${ws}
    group by p.id order by p.created_at`;
  return rows as unknown as Project[];
}

export async function createProject(ws: string, user: U, input: { name: string; description: string; color: string; template?: Template | null }) {
  const name = clean(input.name, 80);
  if (!name) return { error: "Please give the project a name." };
  const color = /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : "#7c5cff";
  const id = await sql().begin(async (tx) => {
    const [p] = await tx`insert into tb_projects (workspace_id, name, description, color)
      values (${ws}, ${name}, ${clean(input.description, 300)}, ${color}) returning id`;
    const tpl = input.template;
    const colIds: string[] = [];
    for (const [i, [col, done]] of (tpl?.columns.length ? tpl.columns : DEFAULT_COLUMNS).entries()) {
      const [c] = await tx`insert into tb_columns (project_id, workspace_id, name, position, is_done)
        values (${p.id}, ${ws}, ${String(col).slice(0, 40)}, ${i}, ${Boolean(done)}) returning id`;
      colIds.push(c.id as string);
    }
    // Template tasks: due dates count from today; every task starts unfinished.
    const today = Date.now();
    for (const [i, [title, col, due, priority, labels, checks]] of (tpl?.tasks ?? []).slice(0, 200).entries()) {
      const column = colIds[Math.min(Math.max(0, Number(col) || 0), colIds.length - 1)]!;
      const [t] = await tx`insert into tb_tasks (workspace_id, project_id, column_id, title, priority, labels, due_date, position, created_by)
        values (${ws}, ${p.id}, ${column}, ${clean(String(title), 200) || "Task"}, ${PRIORITIES.includes(priority) ? priority : "medium"},
          ${(labels ?? []).slice(0, 6).map((l) => String(l).slice(0, 30))},
          ${due === null || due === undefined ? null : new Date(today + Number(due) * 86400_000).toISOString().slice(0, 10)},
          ${(i + 1) * 1000}, ${user.id}) returning id`;
      for (const [j, text] of (checks ?? []).slice(0, 30).entries()) {
        await tx`insert into tb_checks (task_id, workspace_id, text, position) values (${t.id}, ${ws}, ${String(text).slice(0, 200)}, ${j})`;
      }
    }
    await tx`insert into tb_activity (workspace_id, project_id, user_name, text)
      values (${ws}, ${p.id}, ${user.name}, ${tpl ? `created the project “${name}” from the “${tpl.name}” template` : `created the project “${name}”`})`;
    return p.id as string;
  });
  return { id };
}

export async function getProject(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [p] = await sql()`select id, name, description, color from tb_projects where id = ${id} and workspace_id = ${ws}`;
  return (p ?? null) as { id: string; name: string; description: string; color: string } | null;
}

const TASK_FIELDS = (db: ReturnType<typeof sql>) => db`
  t.id, t.project_id, t.column_id, t.title, t.description, t.assignee_id, u.name as assignee_name,
  to_char(t.due_date, 'YYYY-MM-DD') as due_date, t.priority, t.labels, t.position, t.completed_at, t.goal_id, t.cycle_id,
  (select count(*)::int from tb_comments x where x.task_id = t.id) as comments,
  (select count(*)::int from tb_checks x where x.task_id = t.id) as checks_total,
  (select count(*)::int from tb_checks x where x.task_id = t.id and x.done) as checks_done,
  t.milestone_id, to_char(t.created_at, 'YYYY-MM-DD') as start_date, t.repeat,
  (select count(*)::int from tb_attachments x where x.task_id = t.id) as files,
  (select count(*)::int from tb_deps d join tb_tasks b on b.id = d.blocked_by_id join tb_columns bc on bc.id = b.column_id
    where d.task_id = t.id and not bc.is_done) as blocked_by_open`;

export async function getBoard(ws: string, projectId: string) {
  const project = await getProject(ws, projectId);
  if (!project) return null;
  const db = sql();
  const columns = await db`select id, name, position, is_done from tb_columns
    where project_id = ${project.id} order by position`;
  const tasks = await db`select ${TASK_FIELDS(db)}
    from tb_tasks t left join core_users u on u.id = t.assignee_id
    where t.project_id = ${project.id} and t.workspace_id = ${ws}
    order by t.position`;
  return { project, columns: columns as unknown as Column[], tasks: tasks as unknown as Task[] };
}

export async function getTask(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const db = sql();
  const [t] = await db`select ${TASK_FIELDS(db)}, c.name as column_name, c.is_done
    from tb_tasks t left join core_users u on u.id = t.assignee_id join tb_columns c on c.id = t.column_id
    where t.id = ${id} and t.workspace_id = ${ws}`;
  if (!t) return null;
  const checks = await db`select id, text, done from tb_checks where task_id = ${id} order by position`;
  const comments = await db`select id, author_name, body, created_at from tb_comments where task_id = ${id} order by created_at, id`;
  return {
    task: t as unknown as Task & { column_name: string; is_done: boolean },
    checks: checks as unknown as { id: string; text: string; done: boolean }[],
    comments: comments as unknown as { id: number; author_name: string; body: string; created_at: Date }[],
  };
}

export async function members(ws: string) {
  const rows = await sql()`select u.id, u.name, m.role,
      (select count(*)::int from tb_tasks t join tb_columns c on c.id = t.column_id
        where t.assignee_id = u.id and t.workspace_id = ${ws} and not c.is_done) as open_tasks,
      (select count(*)::int from tb_tasks t join tb_columns c on c.id = t.column_id
        where t.assignee_id = u.id and t.workspace_id = ${ws} and not c.is_done and t.due_date < current_date) as overdue,
      (select count(*)::int from tb_tasks t where t.assignee_id = u.id and t.workspace_id = ${ws}
        and t.completed_at > now() - interval '7 days') as done_week
    from core_members m join core_users u on u.id = m.user_id
    where m.workspace_id = ${ws} order by u.name`;
  return rows as unknown as { id: string; name: string; role: string; open_tasks: number; overdue: number; done_week: number }[];
}

async function columnInWorkspace(ws: string, columnId: string) {
  if (!isUuid(columnId)) return null;
  const [c] = await sql()`select id, project_id, name, is_done from tb_columns where id = ${columnId} and workspace_id = ${ws}`;
  return (c ?? null) as { id: string; project_id: string; name: string; is_done: boolean } | null;
}

export async function createTask(ws: string, user: U, input: { columnId: string; title: string }) {
  const title = clean(input.title, 200);
  if (!title) return { error: "Give the task a title." };
  const col = await columnInWorkspace(ws, input.columnId);
  if (!col) return { error: "That column no longer exists." };
  const id = await sql().begin(async (tx) => {
    const [m] = await tx`select coalesce(max(position), 0) + 1000 as p from tb_tasks where column_id = ${col.id}`;
    const [t] = await tx`insert into tb_tasks (workspace_id, project_id, column_id, title, position, created_by, completed_at)
      values (${ws}, ${col.project_id}, ${col.id}, ${title}, ${m.p}, ${user.id}, ${col.is_done ? new Date() : null}) returning id`;
    await tx`insert into tb_activity (workspace_id, project_id, task_id, user_name, text)
      values (${ws}, ${col.project_id}, ${t.id}, ${user.name}, ${`added “${title}” to ${col.name}`})`;
    return t.id as string;
  });
  return { id };
}

/** Moves a task into a column, before another task (or to the end). Positions are spaced floats. */
export async function moveTask(ws: string, user: U, input: { taskId: string; columnId: string; beforeId: string | null }) {
  if (!isUuid(input.taskId)) return { error: "Task not found." };
  const col = await columnInWorkspace(ws, input.columnId);
  if (!col) return { error: "That column no longer exists." };
  const beforeId = isUuid(input.beforeId) ? input.beforeId : null;
  const afterMove: (() => Promise<void>)[] = []; // notifications run after the transaction (they use the pool)
  const result = await sql().begin(async (tx) => {
    const [t] = await tx`select t.*, c.is_done as was_done from tb_tasks t join tb_columns c on c.id = t.column_id
      where t.id = ${input.taskId} and t.workspace_id = ${ws} for update of t`;
    if (!t || t.project_id !== col.project_id) return { error: "Task not found." };
    let pos: number;
    const [before] = beforeId
      ? await tx`select position from tb_tasks where id = ${beforeId} and column_id = ${col.id} and id <> ${t.id}`
      : [];
    if (before) {
      const [prev] = await tx`select max(position) as p from tb_tasks
        where column_id = ${col.id} and position < ${before.position} and id <> ${t.id}`;
      pos = ((prev?.p as number | null) ?? (before.position as number) - 1000) / 2 + (before.position as number) / 2;
    } else {
      const [m] = await tx`select coalesce(max(position), 0) + 1000 as p from tb_tasks where column_id = ${col.id} and id <> ${t.id}`;
      pos = m.p as number;
    }
    await tx`update tb_tasks set column_id = ${col.id}, position = ${pos}, updated_at = now(),
      completed_at = case when ${col.is_done} then coalesce(completed_at, now()) else null end
      where id = ${t.id}`;
    if (t.column_id !== col.id) {
      await tx`insert into tb_activity (workspace_id, project_id, task_id, user_name, text)
        values (${ws}, ${col.project_id}, ${t.id}, ${user.name}, ${`moved “${t.title}” to ${col.name}`})`;
      // G7: automation rules of the new column ("when a task moves to Done, then …").
      const ruled = await runRules(tx, ws, { id: t.id as string, title: t.title as string, project_id: col.project_id as string,
        assignee_id: t.assignee_id as string | null, priority: t.priority as string, labels: t.labels as string[] }, col.id as string, col.name as string);
      if (ruled.assigned && ruled.assigned !== user.id) afterMove.push(() => notifyRuleAssignment(ws, { id: t.id as string, title: t.title as string, project_id: col.project_id as string }, ruled.assigned!, col.name as string));
    }
    // A repeating task that is finished makes its next copy in the first open column.
    if (col.is_done && !t.was_done && isRepeat(t.repeat) && t.repeat !== "none") {
      const today = new Date().toISOString().slice(0, 10);
      const due = t.due_date ? new Date(t.due_date as Date).toISOString().slice(0, 10) : null;
      const next = nextDue(due, t.repeat, today);
      const [first] = await tx`select id from tb_columns where project_id = ${col.project_id} and not is_done order by position limit 1`;
      if (first) {
        const [n] = await tx`insert into tb_tasks (workspace_id, project_id, column_id, title, description, assignee_id, due_date, priority,
            labels, position, created_by, milestone_id, repeat)
          values (${ws}, ${col.project_id}, ${first.id}, ${t.title}, ${t.description}, ${t.assignee_id}, ${next}, ${t.priority},
            ${t.labels}, (select coalesce(min(position), 1000) - 1000 from tb_tasks where column_id = ${first.id}), ${user.id}, null, ${t.repeat})
          returning id`;
        await tx`insert into tb_checks (task_id, workspace_id, text, done, position)
          select ${n.id}, workspace_id, text, false, position from tb_checks where task_id = ${t.id}`;
        // Only the newest copy repeats, so finishing an old one again never makes duplicates.
        await tx`update tb_tasks set repeat = 'none' where id = ${t.id}`;
        await tx`insert into tb_activity (workspace_id, project_id, task_id, user_name, text)
          values (${ws}, ${col.project_id}, ${n.id}, ${user.name}, ${`“${t.title}” repeats: next one is due ${next}`})`;
        return { ok: true as const, repeated: next };
      }
    }
    return { ok: true as const };
  });
  for (const f of afterMove) await f();
  return result;
}

export async function updateTask(
  ws: string,
  user: U,
  id: string,
  patch: { title?: string; description?: string; assignee?: string; due?: string; priority?: string; labels?: string; milestone?: string; repeat?: string; goal?: string; cycle?: string },
) {
  const found = await getTask(ws, id);
  if (!found) return { error: "Task not found." };
  const t = found.task;
  const title = patch.title !== undefined ? clean(patch.title, 200) || t.title : t.title;
  const description = patch.description !== undefined ? clean(patch.description, 5000) : t.description;
  let assignee = t.assignee_id;
  if (patch.assignee !== undefined) {
    assignee = null;
    if (isUuid(patch.assignee)) {
      const [m] = await sql()`select 1 from core_members where workspace_id = ${ws} and user_id = ${patch.assignee}`;
      if (m) assignee = patch.assignee;
    }
  }
  const due = patch.due !== undefined ? (/^\d{4}-\d{2}-\d{2}$/.test(patch.due) ? patch.due : null) : t.due_date;
  const priority = PRIORITIES.includes(patch.priority as Priority) ? (patch.priority as Priority) : t.priority;
  const labels = patch.labels !== undefined
    ? [...new Set(patch.labels.split(",").map((x) => x.trim().toLowerCase().replace(/[^a-z0-9-]/g, "")).filter(Boolean))].slice(0, 6)
    : t.labels;
  let milestone = t.milestone_id;
  if (patch.milestone !== undefined) {
    milestone = null;
    if (isUuid(patch.milestone)) {
      // Only a milestone of the task's own project.
      const [m] = await sql()`select id from tb_milestones where id = ${patch.milestone} and project_id = ${t.project_id} and workspace_id = ${ws}`;
      if (m) milestone = m.id as string;
    }
  }
  const own = await ownGoalAndCycle(ws, t.project_id, patch.goal, patch.cycle);
  const goal = own.goal === undefined ? (t as { goal_id?: string | null }).goal_id ?? null : own.goal;
  const cycle = own.cycle === undefined ? (t as { cycle_id?: string | null }).cycle_id ?? null : own.cycle;
  await sql()`update tb_tasks set title = ${title}, description = ${description}, assignee_id = ${assignee},
    due_date = ${due}, priority = ${priority}, labels = ${labels}, milestone_id = ${milestone}, goal_id = ${goal}, cycle_id = ${cycle},
    repeat = ${patch.repeat !== undefined && isRepeat(patch.repeat) ? patch.repeat : t.repeat}, updated_at = now()
    where id = ${id} and workspace_id = ${ws}`;
  if (assignee !== t.assignee_id && assignee) {
    const [u] = await sql()`select name from core_users where id = ${assignee}`;
    await sql()`insert into tb_activity (workspace_id, project_id, task_id, user_name, text)
      values (${ws}, ${t.project_id}, ${id}, ${user.name}, ${`assigned “${title}” to ${u?.name}`})`;
    if (assignee !== user.id)
      await notify(ws, [assignee], { taskId: id, projectId: t.project_id, kind: "assigned", body: `${user.name} assigned “${title}” to you.` });
  }
  return { ok: true as const };
}

export async function deleteTask(ws: string, user: U, id: string) {
  const found = await getTask(ws, id);
  if (!found) return { error: "Task not found." };
  await sql()`delete from tb_tasks where id = ${id} and workspace_id = ${ws}`;
  await sql()`insert into tb_activity (workspace_id, project_id, user_name, text)
    values (${ws}, ${found.task.project_id}, ${user.name}, ${`deleted “${found.task.title}”`})`;
  return { ok: true as const, projectId: found.task.project_id };
}

export async function addCheck(ws: string, taskId: string, text: string) {
  const t = clean(text, 200);
  if (!t || !(await getTask(ws, taskId))) return;
  await sql()`insert into tb_checks (task_id, workspace_id, text, position)
    values (${taskId}, ${ws}, ${t}, (select coalesce(max(position), -1) + 1 from tb_checks where task_id = ${taskId}))`;
}

export async function toggleCheck(ws: string, checkId: string) {
  if (!isUuid(checkId)) return;
  await sql()`update tb_checks set done = not done where id = ${checkId} and workspace_id = ${ws}`;
}

export async function deleteCheck(ws: string, checkId: string) {
  if (!isUuid(checkId)) return;
  await sql()`delete from tb_checks where id = ${checkId} and workspace_id = ${ws}`;
}

export async function addComment(ws: string, user: U, taskId: string, body: string) {
  const b = clean(body, 4000);
  if (!b) return { error: "Write a comment first." };
  if (!(await getTask(ws, taskId))) return { error: "Task not found." };
  await sql()`insert into tb_comments (task_id, workspace_id, author_id, author_name, body)
    values (${taskId}, ${ws}, ${user.id}, ${user.name}, ${b})`;
  const mentioned = await notifyMentions(ws, user, taskId, b);
  return { ok: true as const, mentioned: mentioned.length };
}

export async function addColumn(ws: string, projectId: string, name: string) {
  const n = clean(name, 40);
  if (!n || !(await getProject(ws, projectId))) return;
  // New columns go before the "done" column.
  await sql().begin(async (tx) => {
    const [d] = await tx`select position from tb_columns where project_id = ${projectId} and is_done order by position limit 1`;
    const pos = d ? (d.position as number) : 99;
    await tx`update tb_columns set position = position + 1 where project_id = ${projectId} and position >= ${pos}`;
    await tx`insert into tb_columns (project_id, workspace_id, name, position) values (${projectId}, ${ws}, ${n}, ${pos})`;
  });
}

export async function renameColumn(ws: string, columnId: string, name: string) {
  const n = clean(name, 40);
  if (!n || !isUuid(columnId)) return;
  await sql()`update tb_columns set name = ${n} where id = ${columnId} and workspace_id = ${ws}`;
}

export async function myTasks(ws: string, userId: string) {
  const db = sql();
  const rows = await db`select ${TASK_FIELDS(db)}, p.name as project_name, p.color as project_color, c.name as column_name
    from tb_tasks t
    join tb_columns c on c.id = t.column_id
    join tb_projects p on p.id = t.project_id
    left join core_users u on u.id = t.assignee_id
    where t.workspace_id = ${ws} and t.assignee_id = ${userId} and not c.is_done
    order by t.due_date nulls last, t.position`;
  return rows as unknown as (Task & { project_name: string; project_color: string; column_name: string })[];
}

export async function recentActivity(ws: string, projectId?: string, limit = 12) {
  const rows = await sql()`select user_name, text, created_at, task_id from tb_activity
    where workspace_id = ${ws} and (${projectId ?? null}::uuid is null or project_id = ${projectId ?? null})
    order by created_at desc, id desc limit ${limit}`;
  return rows as unknown as { user_name: string; text: string; created_at: Date; task_id: string | null }[];
}
