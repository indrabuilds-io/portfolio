import "server-only";
import { sql } from "@p10/core/db.ts";
import { cyclePace, cycleState, goalHealth, rebalance, weeklyActivity, type LoadTask } from "./g7-rules.ts";

/** G7b: data for the role dashboards. The deciding is done by the pure rules in g7-rules.ts. */
const today = () => new Date().toISOString().slice(0, 10);

/** Open tasks across projects. "Started" = past the project's first column; "blocked" = waits on an unfinished task. */
async function openTasks(ws: string) {
  return (await sql()`select t.id, t.title, t.project_id, p.name as project, t.assignee_id, to_char(t.due_date, 'YYYY-MM-DD') as due_date, t.priority,
      c.position > (select min(position) from tb_columns f where f.project_id = t.project_id) as started,
      exists (select 1 from tb_deps d join tb_tasks b on b.id = d.blocked_by_id join tb_columns bc on bc.id = b.column_id
        where d.task_id = t.id and not bc.is_done) as blocked,
      t.cycle_id
    from tb_tasks t join tb_columns c on c.id = t.column_id join tb_projects p on p.id = t.project_id
    where t.workspace_id = ${ws} and not c.is_done`) as unknown as (LoadTask & { project_id: string; project: string; assignee_id: string | null; cycle_id: string | null })[];
}

async function team(ws: string) {
  return (await sql()`select u.id, u.name, m.role from core_members m join core_users u on u.id = m.user_id where m.workspace_id = ${ws} order by u.name`) as unknown as { id: string; name: string; role: string }[];
}

async function goalsAndCycles(ws: string) {
  const d = today();
  const goals = (await sql()`select g.id, g.title, g.project_id, p.name as project, to_char(g.target_date, 'YYYY-MM-DD') as target_date,
      count(t.id)::int as total, count(t.id) filter (where c.is_done)::int as done
    from tb_goals g join tb_projects p on p.id = g.project_id left join tb_tasks t on t.goal_id = g.id left join tb_columns c on c.id = t.column_id
    where g.workspace_id = ${ws} group by g.id, p.name`).map((g) => ({ id: g.id as string, title: g.title as string, project: g.project as string, project_id: g.project_id as string,
      health: goalHealth({ target_date: g.target_date as string | null }, g.done as number, g.total as number, d) }));
  const cycles = (await sql()`select y.id, y.name, y.project_id, p.name as project, to_char(y.starts_on, 'YYYY-MM-DD') as starts_on, to_char(y.ends_on, 'YYYY-MM-DD') as ends_on,
      count(t.id)::int as total, count(t.id) filter (where c.is_done)::int as done
    from tb_cycles y join tb_projects p on p.id = y.project_id left join tb_tasks t on t.cycle_id = y.id left join tb_columns c on c.id = t.column_id
    where y.workspace_id = ${ws} group by y.id, p.name`).map((y) => {
      const c = { starts_on: y.starts_on as string, ends_on: y.ends_on as string };
      return { id: y.id as string, name: y.name as string, project: y.project as string, project_id: y.project_id as string, ...c,
        state: cycleState(c, d), pace: cyclePace(c, y.done as number, y.total as number, d), done: y.done as number, total: y.total as number };
    });
  return { goals, cycles: cycles.filter((c) => c.state === "active") };
}

async function analytics(ws: string) {
  const rows = await sql()`select to_char(t.created_at, 'YYYY-MM-DD') as created, to_char(t.completed_at, 'YYYY-MM-DD') as completed, t.assignee_id as assignee
    from tb_tasks t where t.workspace_id = ${ws} and (t.created_at > now() - interval '8 weeks' or t.completed_at > now() - interval '8 weeks')`;
  return weeklyActivity(rows as unknown as { created: string; completed: string | null; assignee: string | null }[], today(), 8);
}

/** Owners and admins: the team view. */
export async function leadDashboard(ws: string) {
  const [tasks, people, gc, act] = await Promise.all([openTasks(ws), team(ws), goalsAndCycles(ws), analytics(ws)]);
  const doers = people.filter((p) => p.role !== "viewer");
  const assigned = tasks.filter((t): t is typeof t & { assignee_id: string } => t.assignee_id !== null);
  const d = today();
  const load = doers.map((p) => {
    const mine = assigned.filter((t) => t.assignee_id === p.id);
    return { ...p, open: mine.length, late: mine.filter((t) => t.due_date && t.due_date < d).length, done8: act.byPerson.get(p.id) ?? 0 };
  });
  return {
    load, suggestions: rebalance(doers, assigned, d), names: Object.fromEntries(people.map((p) => [p.id, p.name])),
    goalsAtRisk: gc.goals.filter((g) => g.health.state === "late" || g.health.state === "at-risk"), cycles: gc.cycles, weeks: act.weeks, medianDays: act.medianDays,
    unassigned: tasks.filter((t) => !t.assignee_id).length,
  };
}

/** Members: their own week. */
export async function memberDashboard(ws: string, me: string) {
  const [tasks, gc, act] = await Promise.all([openTasks(ws), goalsAndCycles(ws), analytics(ws)]);
  const mine = tasks.filter((t) => t.assignee_id === me);
  const active = new Set(gc.cycles.map((c) => c.id));
  const d = today();
  return {
    inCycle: mine.filter((t) => t.cycle_id && active.has(t.cycle_id)), late: mine.filter((t) => t.due_date && t.due_date < d),
    open: mine.length, doneThisWeek: act.weeks.at(-1) ? (await sql()`select count(*)::int n from tb_tasks where workspace_id = ${ws} and assignee_id = ${me}
      and completed_at >= date_trunc('week', now())`)[0]!.n as number : 0,
    cycles: gc.cycles,
  };
}

/** Viewers (and everyone): health of each project. */
export async function projectHealth(ws: string) {
  const d = today();
  return (await sql()`select p.id, p.name, count(t.id)::int as total, count(t.id) filter (where c.is_done)::int as done,
      count(t.id) filter (where not c.is_done and t.due_date < ${d}::date)::int as late
    from tb_projects p left join tb_tasks t on t.project_id = p.id left join tb_columns c on c.id = t.column_id
    where p.workspace_id = ${ws} group by p.id order by p.name`) as unknown as { id: string; name: string; total: number; done: number; late: number }[];
}
