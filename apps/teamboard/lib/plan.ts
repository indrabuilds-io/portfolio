import "server-only";
import { sql } from "@p10/core/db.ts";
import { isUuid } from "./board.ts";
import { milestoneHealth, rankNextActions, todayUtc, wouldCycle, type Dep, type NbaTask } from "./next-action.ts";

/** Milestones, dependencies and "My Next Best Action". Every query is scoped to the workspace. */
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);
type U = { id: string; name: string };

async function workspaceTasks(ws: string) {
  const rows = await sql()`select t.id, t.title, t.project_id, p.name as project_name, t.assignee_id,
      to_char(t.due_date, 'YYYY-MM-DD') as due_date, t.priority, c.is_done as done,
      (not c.is_done and c.position > 0) as started, to_char(m.due_date, 'YYYY-MM-DD') as milestone_due, t.milestone_id
    from tb_tasks t join tb_columns c on c.id = t.column_id join tb_projects p on p.id = t.project_id
    left join tb_milestones m on m.id = t.milestone_id
    where t.workspace_id = ${ws}`;
  return rows as unknown as (NbaTask & { milestone_id: string | null })[];
}

async function workspaceDeps(ws: string) {
  return (await sql()`select task_id, blocked_by_id from tb_deps where workspace_id = ${ws}`) as unknown as Dep[];
}

export async function nextBestActions(ws: string, me: string) {
  const [tasks, deps] = await Promise.all([workspaceTasks(ws), workspaceDeps(ws)]);
  return rankNextActions(tasks, deps, me, todayUtc());
}

// ---------- Dependencies ----------

export async function taskDeps(ws: string, taskId: string) {
  if (!isUuid(taskId)) return { blockedBy: [], blocking: [] };
  const blockedBy = await sql()`select b.id, b.title, c.is_done as done from tb_deps d
    join tb_tasks b on b.id = d.blocked_by_id join tb_columns c on c.id = b.column_id
    where d.task_id = ${taskId} and d.workspace_id = ${ws} order by b.title`;
  const blocking = await sql()`select w.id, w.title, c.is_done as done from tb_deps d
    join tb_tasks w on w.id = d.task_id join tb_columns c on c.id = w.column_id
    where d.blocked_by_id = ${taskId} and d.workspace_id = ${ws} order by w.title`;
  type R = { id: string; title: string; done: boolean }[];
  return { blockedBy: blockedBy as unknown as R, blocking: blocking as unknown as R };
}

export async function addDependency(ws: string, user: U, taskId: string, blockedById: string) {
  if (!isUuid(taskId) || !isUuid(blockedById)) return { error: "Choose a task." };
  if (taskId === blockedById) return { error: "A task cannot wait for itself." };
  const both = await sql()`select id, title, project_id from tb_tasks where workspace_id = ${ws} and id in (${taskId}, ${blockedById})`;
  const t = both.find((r) => r.id === taskId);
  const b = both.find((r) => r.id === blockedById);
  if (!t || !b) return { error: "Task not found." };
  if (wouldCycle(await workspaceDeps(ws), taskId, blockedById))
    return { error: `“${b.title}” already waits for this task, so this would make a loop where neither can start.` };
  await sql()`insert into tb_deps (task_id, blocked_by_id, workspace_id) values (${taskId}, ${blockedById}, ${ws}) on conflict do nothing`;
  await sql()`insert into tb_activity (workspace_id, project_id, task_id, user_name, text)
    values (${ws}, ${t.project_id}, ${taskId}, ${user.name}, ${`marked “${t.title}” as blocked by “${b.title}”`})`;
  return { ok: true as const };
}

export async function removeDependency(ws: string, taskId: string, blockedById: string) {
  if (!isUuid(taskId) || !isUuid(blockedById)) return;
  await sql()`delete from tb_deps where task_id = ${taskId} and blocked_by_id = ${blockedById} and workspace_id = ${ws}`;
}

// ---------- Milestones ----------

export type Milestone = { id: string; name: string; due_date: string | null; health: ReturnType<typeof milestoneHealth> };

export async function projectMilestones(ws: string, projectId: string): Promise<Milestone[]> {
  if (!isUuid(projectId)) return [];
  const ms = await sql()`select id, name, to_char(due_date, 'YYYY-MM-DD') as due_date from tb_milestones
    where project_id = ${projectId} and workspace_id = ${ws} order by due_date nulls last, created_at`;
  const tasks = await sql()`select t.milestone_id, c.is_done as done,
      exists (select 1 from tb_deps d join tb_tasks b on b.id = d.blocked_by_id join tb_columns bc on bc.id = b.column_id
        where d.task_id = t.id and not bc.is_done) as blocked
    from tb_tasks t join tb_columns c on c.id = t.column_id
    where t.project_id = ${projectId} and t.milestone_id is not null`;
  const today = todayUtc();
  return ms.map((m) => ({
    id: m.id as string, name: m.name as string, due_date: m.due_date as string | null,
    health: milestoneHealth({ due_date: m.due_date as string | null },
      tasks.filter((t) => t.milestone_id === m.id).map((t) => ({ done: t.done as boolean, blocked: t.blocked as boolean })), today),
  }));
}

export async function createMilestone(ws: string, user: U, projectId: string, name: string, due: string) {
  const n = clean(name, 80);
  if (!n) return { error: "Give the milestone a name." };
  if (!isUuid(projectId)) return { error: "Project not found." };
  const [p] = await sql()`select id from tb_projects where id = ${projectId} and workspace_id = ${ws}`;
  if (!p) return { error: "Project not found." };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null;
  await sql()`insert into tb_milestones (workspace_id, project_id, name, due_date) values (${ws}, ${projectId}, ${n}, ${date})`;
  await sql()`insert into tb_activity (workspace_id, project_id, user_name, text)
    values (${ws}, ${projectId}, ${user.name}, ${`added the milestone “${n}”`})`;
  return { ok: true as const };
}

export async function deleteMilestone(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from tb_milestones where id = ${id} and workspace_id = ${ws}`;
}
