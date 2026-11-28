import "server-only";
import type { TransactionSql } from "postgres";
import { sql } from "@p10/core/db.ts";
import { notify } from "./collab.ts";
import { checkCycleDates, cleanLabel, cyclePace, cycleState, describeRule, goalHealth, isRuleAction, type RuleAction } from "./g7-rules.ts";
import { PRIORITIES, type Priority } from "./schema.ts";

/** G7: goals, cycles and automation rules for one project. */
type U = { id: string; name: string };
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const clean = (s: string, n: number) => s.replace(/\s+/g, " ").trim().slice(0, n);
const today = () => new Date().toISOString().slice(0, 10);
const log = (ws: string, pid: string, user: string, text: string, taskId: string | null = null) =>
  sql()`insert into tb_activity (workspace_id, project_id, task_id, user_name, text) values (${ws}, ${pid}, ${taskId}, ${user}, ${text})`;

async function projectIn(ws: string, pid: string) {
  if (!isUuid(pid)) return null;
  const [p] = await sql()`select id from tb_projects where id = ${pid} and workspace_id = ${ws}`;
  return p ? (p.id as string) : null;
}

// ---------- Goals ----------
export async function projectGoals(ws: string, pid: string) {
  const rows = await sql()`select g.id, g.title, to_char(g.target_date, 'YYYY-MM-DD') as target_date,
      count(t.id)::int as total, count(t.id) filter (where c.is_done)::int as done
    from tb_goals g left join tb_tasks t on t.goal_id = g.id left join tb_columns c on c.id = t.column_id
    where g.workspace_id = ${ws} and g.project_id = ${pid} group by g.id order by g.target_date nulls last, g.created_at`;
  return rows.map((g) => ({ id: g.id as string, title: g.title as string, target_date: g.target_date as string | null,
    health: goalHealth({ target_date: g.target_date as string | null }, g.done as number, g.total as number, today()) }));
}
export async function createGoal(ws: string, user: U, pid: string, title: string, target: string) {
  if (!(await projectIn(ws, pid))) return { error: "Project not found." };
  const t = clean(title, 120);
  if (!t) return { error: "Give the goal a short title." };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(target) ? target : null;
  await sql()`insert into tb_goals (workspace_id, project_id, title, target_date) values (${ws}, ${pid}, ${t}, ${date})`;
  await log(ws, pid, user.name, `added the goal “${t}”`);
  return { ok: true as const };
}
export async function deleteGoal(ws: string, id: string) {
  if (isUuid(id)) await sql()`delete from tb_goals where id = ${id} and workspace_id = ${ws}`;
}

// ---------- Cycles ----------
export async function projectCycles(ws: string, pid: string) {
  const rows = await sql()`select y.id, y.name, to_char(y.starts_on, 'YYYY-MM-DD') as starts_on, to_char(y.ends_on, 'YYYY-MM-DD') as ends_on,
      count(t.id)::int as total, count(t.id) filter (where c.is_done)::int as done
    from tb_cycles y left join tb_tasks t on t.cycle_id = y.id left join tb_columns c on c.id = t.column_id
    where y.workspace_id = ${ws} and y.project_id = ${pid} group by y.id order by y.starts_on`;
  const d = today();
  return rows.map((y) => {
    const c = { starts_on: y.starts_on as string, ends_on: y.ends_on as string };
    return { id: y.id as string, name: y.name as string, ...c, done: y.done as number, total: y.total as number, state: cycleState(c, d), pace: cyclePace(c, y.done as number, y.total as number, d) };
  });
}
export async function createCycle(ws: string, user: U, pid: string, name: string, starts: string, ends: string) {
  if (!(await projectIn(ws, pid))) return { error: "Project not found." };
  const n = clean(name, 60);
  if (!n) return { error: "Give the cycle a name, e.g. Sprint 12." };
  const bad = checkCycleDates(starts, ends);
  if (bad) return { error: bad };
  await sql()`insert into tb_cycles (workspace_id, project_id, name, starts_on, ends_on) values (${ws}, ${pid}, ${n}, ${starts}, ${ends})`;
  await log(ws, pid, user.name, `planned the cycle “${n}” (${starts} – ${ends})`);
  return { ok: true as const };
}
export async function deleteCycle(ws: string, id: string) {
  if (isUuid(id)) await sql()`delete from tb_cycles where id = ${id} and workspace_id = ${ws}`;
}
/** A goal or cycle id is kept only when it belongs to the task's own project. */
export async function ownGoalAndCycle(ws: string, pid: string, goal: string | undefined, cycle: string | undefined) {
  const one = async (table: "tb_goals" | "tb_cycles", id: string | undefined) => {
    if (id === undefined) return undefined;
    if (!isUuid(id)) return null;
    const [r] = table === "tb_goals"
      ? await sql()`select id from tb_goals where id = ${id} and project_id = ${pid} and workspace_id = ${ws}`
      : await sql()`select id from tb_cycles where id = ${id} and project_id = ${pid} and workspace_id = ${ws}`;
    return r ? (r.id as string) : null;
  };
  return { goal: await one("tb_goals", goal), cycle: await one("tb_cycles", cycle) };
}

// ---------- Automation rules ----------
export async function projectRules(ws: string, pid: string) {
  const rows = await sql()`select r.id, r.action, r.value, c.name as column from tb_rules r join tb_columns c on c.id = r.column_id
    where r.workspace_id = ${ws} and r.project_id = ${pid} order by r.created_at`;
  const names = Object.fromEntries((await sql()`select u.id, u.name from core_members m join core_users u on u.id = m.user_id where m.workspace_id = ${ws}`)
    .map((u) => [u.id, u.name]));
  return rows.map((r) => ({ id: r.id as string, text: describeRule({ column: r.column as string, action: r.action as RuleAction, value: r.value as string }, names) }));
}
export async function createRule(ws: string, user: U, pid: string, input: { column: string; action: string; value: string }) {
  if (!(await projectIn(ws, pid))) return { error: "Project not found." };
  if (!isUuid(input.column)) return { error: "Choose a column." };
  const [col] = await sql()`select id, name from tb_columns where id = ${input.column} and project_id = ${pid}`;
  if (!col) return { error: "Choose a column of this project." };
  if (!isRuleAction(input.action)) return { error: "Choose what should happen." };
  let value = "";
  if (input.action === "assign") {
    const [m] = isUuid(input.value) ? await sql()`select 1 from core_members where workspace_id = ${ws} and user_id = ${input.value} and role <> 'viewer'` : [];
    if (!m) return { error: "Choose someone on the team who can edit." };
    value = input.value;
  } else if (input.action === "priority") {
    if (!PRIORITIES.includes(input.value as Priority)) return { error: "Choose a priority." };
    value = input.value;
  } else {
    value = cleanLabel(input.value);
    if (!value) return { error: "Type a label (letters, numbers and dashes)." };
  }
  const [n] = await sql()`select count(*)::int as n from tb_rules where project_id = ${pid}`;
  if ((n?.n as number) >= 20) return { error: "Up to 20 rules per project." };
  await sql()`insert into tb_rules (workspace_id, project_id, column_id, action, value) values (${ws}, ${pid}, ${col.id}, ${input.action}, ${value})`;
  await log(ws, pid, user.name, `added the rule “${describeRule({ column: col.name as string, action: input.action, value }, {})}”`.replace("someone who left", "a teammate"));
  return { ok: true as const };
}
export async function deleteRule(ws: string, id: string) {
  if (isUuid(id)) await sql()`delete from tb_rules where id = ${id} and workspace_id = ${ws}`;
}

/**
 * Runs the rules of the column a task was just moved into, inside the move's transaction (only `tx`: the dev
 * database has one connection). Each change is logged as "Rule: …"; an assignment also notifies the person (after).
 */
export async function runRules(tx: TransactionSql<Record<string, unknown>>, ws: string, task: { id: string; title: string; project_id: string; assignee_id: string | null; priority: string; labels: string[] }, columnId: string, columnName: string) {
  const rules = await tx`select action, value from tb_rules where column_id = ${columnId} and workspace_id = ${ws} order by created_at`;
  const notes: string[] = [];
  let assigned: string | null = null;
  for (const r of rules) {
    if (r.action === "assign" && r.value !== task.assignee_id) {
      const [m] = await tx`select u.name from core_members m join core_users u on u.id = m.user_id where m.workspace_id = ${ws} and m.user_id = ${r.value}`;
      if (!m) continue; // the person left: the rule does nothing
      await tx`update tb_tasks set assignee_id = ${r.value} where id = ${task.id}`;
      task.assignee_id = r.value as string;
      assigned = r.value as string;
      notes.push(`assigned it to ${m.name}`);
    } else if (r.action === "priority" && r.value !== task.priority) {
      await tx`update tb_tasks set priority = ${r.value} where id = ${task.id}`;
      task.priority = r.value as string;
      notes.push(`set priority to ${r.value}`);
    } else if (r.action === "label" && !task.labels.includes(r.value as string) && task.labels.length < 6) {
      task.labels = [...task.labels, r.value as string];
      await tx`update tb_tasks set labels = ${task.labels} where id = ${task.id}`;
      notes.push(`added the label ${r.value}`);
    }
  }
  if (notes.length) {
    await tx`insert into tb_activity (workspace_id, project_id, task_id, user_name, text)
      values (${ws}, ${task.project_id}, ${task.id}, 'Rule', ${`moved to ${columnName}: ${notes.join(", ")} on “${task.title}”`})`;
  }
  return { assigned, notes };
}
export async function notifyRuleAssignment(ws: string, task: { id: string; title: string; project_id: string }, to: string, column: string) {
  await notify(ws, [to], { taskId: task.id, projectId: task.project_id, kind: "assigned", body: `A rule assigned “${task.title}” to you when it moved to ${column}.` });
}
