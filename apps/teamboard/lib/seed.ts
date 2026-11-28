import "server-only";
import { randomBytes } from "node:crypto";
import type { Sql } from "@p10/core/db.ts";

export const DEFAULT_COLUMNS: [string, boolean][] = [
  ["To do", false],
  ["In progress", false],
  ["Review", false],
  ["Done", true],
];

// [title, column index, assignee index (0 = demo visitor), due in days (null = none), priority, labels, description?, checklist?]
type T = [string, number, number | null, number | null, "low" | "medium" | "high", string[], string?, [string, boolean][]?];

const PROJECTS: { name: string; color: string; description: string; tasks: T[] }[] = [
  {
    name: "Website relaunch",
    color: "#7c5cff",
    description: "New marketing site with pricing, blog and customer stories.",
    tasks: [
      ["Write homepage copy", 1, 0, 2, "high", ["content"], "Hero, three benefit blocks and the final call to action. Keep the headline under 8 words.",
        [["Hero headline", true], ["Benefits section", true], ["Customer quote", false], ["Final call to action", false]]],
      ["Design pricing page", 2, 1, 1, "high", ["design"], "Three plans side by side, yearly toggle, FAQ below."],
      ["Set up blog with categories", 0, 2, 9, "medium", ["dev"]],
      ["Collect 5 customer logos", 0, 3, 5, "low", ["content"]],
      ["Mobile navigation menu", 1, 2, -1, "high", ["dev", "bug"], "The menu does not close after tapping a link on iOS Safari."],
      ["Choose stock photos", 3, 1, -6, "low", ["design"]],
      ["Set up analytics events", 0, null, 12, "medium", ["dev"]],
      ["Write 3 customer stories", 0, 0, 14, "medium", ["content"], "", [["Interview Acme", false], ["Interview Globex", false], ["Interview Initech", false]]],
      ["Domain and SSL", 3, 2, -10, "high", ["dev"]],
      ["Cookie banner", 2, 2, 3, "medium", ["dev", "legal"]],
      ["SEO titles and descriptions", 1, 3, 4, "medium", ["content"]],
      ["Style guide: colours and type", 3, 1, -12, "medium", ["design"]],
    ],
  },
  {
    name: "Mobile app v2",
    color: "#ec4899",
    description: "Offline mode, dark mode and faster start-up.",
    tasks: [
      ["Offline sync for notes", 1, 2, 6, "high", ["dev"], "Queue edits while offline and replay them in order when back online."],
      ["Dark mode colours", 2, 1, 2, "medium", ["design"]],
      ["Crash on Android 12 when sharing", 0, 2, 0, "high", ["bug"]],
      ["App Store screenshots", 0, 1, 10, "low", ["design"]],
      ["Reduce start-up time below 1.5 s", 1, 0, 8, "high", ["dev", "performance"]],
      ["Beta test with 20 users", 0, 3, 15, "medium", ["research"]],
      ["Push notification settings", 3, 2, -4, "medium", ["dev"]],
      ["Onboarding screens", 3, 1, -8, "medium", ["design"]],
    ],
  },
  {
    name: "Q1 marketing",
    color: "#14b8a6",
    description: "Launch campaign for the new plans.",
    tasks: [
      ["Launch email to customers", 0, 3, 7, "high", ["email"]],
      ["Weekly newsletter", 0, 0, 3, "medium", ["email"], "Three short updates and one customer tip.", [["Pick 3 updates", false], ["Customer tip", false], ["Schedule send", false]]],
      ["Webinar: what's new", 0, 0, 20, "medium", ["event"]],
      ["LinkedIn ads budget", 2, 3, 1, "medium", ["ads"]],
      ["Press release draft", 1, 0, 4, "medium", ["content"]],
      ["Partner newsletter swap", 3, 3, -3, "low", ["email"]],
      ["Update sales deck", 3, 0, -5, "medium", ["content"]],
    ],
  },
];

const COMMENTS: [string, number, string][] = [
  ["Write homepage copy", 1, "Love the new headline. Can we try one version that mentions teams?"],
  ["Write homepage copy", 0, "Good idea, I'll add a second option today."],
  ["Mobile navigation menu", 2, "Found it: the click handler runs before the route change. Fix is in review soon."],
  ["Design pricing page", 3, "Sales asked for a 'Most popular' badge on the middle plan."],
  ["Design pricing page", 1, "@Alex can you check the plan names in the copy before Friday?"],
];

// Milestones per project: [name, due in days, task titles].
const MILESTONES: [project: string, name: string, due: number, tasks: string[]][] = [
  ["Website relaunch", "Content ready", 5, ["Write homepage copy", "Collect 5 customer logos", "SEO titles and descriptions", "Choose stock photos"]],
  ["Website relaunch", "Launch", 14, ["Design pricing page", "Set up blog with categories", "Mobile navigation menu", "Cookie banner",
    "Set up analytics events", "Write 3 customer stories", "Domain and SSL", "Style guide: colours and type"]],
  ["Mobile app v2", "Beta release", 10, ["Offline sync for notes", "Dark mode colours", "Crash on Android 12 when sharing",
    "Reduce start-up time below 1.5 s", "Push notification settings", "Onboarding screens"]],
];
// [task, blocked by]
const DEPS: [string, string][] = [
  ["Design pricing page", "Write homepage copy"],
  ["Write 3 customer stories", "Collect 5 customer logos"],
  ["Set up analytics events", "Cookie banner"],
  ["Beta test with 20 users", "Crash on Android 12 when sharing"],
  ["Beta test with 20 users", "Offline sync for notes"],
  ["Set up blog with categories", "Domain and SSL"],
];

const day = (offset: number) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10);

export async function seedDemo(tx: Sql, ws: { workspaceId: string; userId: string }) {
  const people: { id: string; name: string }[] = [{ id: ws.userId, name: "Alex Morgan" }];
  for (const name of ["Priya Shah", "Diego Ramos", "Mei Chen"]) {
    const [u] = await tx`insert into core_users (app, email, name, is_demo)
      values ('teamboard', ${`${name.split(" ")[0]!.toLowerCase()}-${randomBytes(4).toString("hex")}@demo.local`}, ${name}, true) returning id`;
    await tx`insert into core_members (workspace_id, user_id, role) values (${ws.workspaceId}, ${u.id}, 'member')`;
    people.push({ id: u.id as string, name });
  }
  const taskIds = new Map<string, string>();
  const projIds = new Map<string, string>();
  let seq = 0;
  for (const [pi, p] of PROJECTS.entries()) {
    const created = new Date(Date.now() - (20 - pi * 4) * 86400_000);
    const [proj] = await tx`insert into tb_projects (workspace_id, name, description, color, created_at)
      values (${ws.workspaceId}, ${p.name}, ${p.description}, ${p.color}, ${created}) returning id`;
    projIds.set(p.name, proj.id as string);
    const cols: string[] = [];
    for (const [ci, [name, done]] of DEFAULT_COLUMNS.entries()) {
      const [c] = await tx`insert into tb_columns (project_id, workspace_id, name, position, is_done)
        values (${proj.id}, ${ws.workspaceId}, ${name}, ${ci}, ${done}) returning id`;
      cols.push(c.id as string);
    }
    const perColumn = new Map<number, number>();
    for (const [title, col, who, due, priority, labels, description, checks] of p.tasks) {
      const pos = (perColumn.get(col) ?? 0) + 1;
      perColumn.set(col, pos);
      const done = DEFAULT_COLUMNS[col]![1];
      const completedAt = done ? new Date(Date.now() + (due ?? -1) * 86400_000) : null;
      // Realistic history for the dashboard's activity chart: finished tasks were created 3–11 days before they were done,
      // open ones over the last six weeks (fixed pattern, so every demo looks the same).
      seq++;
      const createdAt = completedAt ? new Date(completedAt.getTime() - (3 + (seq % 9)) * 86400_000) : new Date(Date.now() - (1 + ((seq * 5) % 42)) * 86400_000);
      const [t] = await tx`insert into tb_tasks
        (workspace_id, project_id, column_id, title, description, assignee_id, due_date, priority, labels, position, created_by, completed_at, created_at)
        values (${ws.workspaceId}, ${proj.id}, ${cols[col]!}, ${title}, ${description ?? ""},
          ${who === null ? null : people[who]!.id}, ${due === null ? null : day(due)}, ${priority}, ${labels},
          ${pos * 1000}, ${ws.userId}, ${completedAt}, ${createdAt})
        returning id`;
      taskIds.set(title, t.id as string);
      for (const [i, [text, isDone]] of (checks ?? []).entries()) {
        await tx`insert into tb_checks (task_id, workspace_id, text, done, position)
          values (${t.id}, ${ws.workspaceId}, ${text}, ${isDone}, ${i})`;
      }
      if (done) {
        await tx`insert into tb_activity (workspace_id, project_id, task_id, user_name, text, created_at)
          values (${ws.workspaceId}, ${proj.id}, ${t.id}, ${who === null ? "Alex Morgan" : people[who]!.name},
            ${`moved “${title}” to Done`}, ${new Date(Date.now() + (due ?? -1) * 86400_000)})`;
      }
    }
  }
  await tx`update tb_tasks set repeat = 'weekly' where id = ${taskIds.get("Weekly newsletter")!}`;
  const [pricing] = await tx`select project_id from tb_tasks where id = ${taskIds.get("Design pricing page")!}`;
  await tx`insert into tb_notifications (workspace_id, user_id, task_id, project_id, kind, body, created_at)
    values (${ws.workspaceId}, ${ws.userId}, ${taskIds.get("Design pricing page")!}, ${pricing!.project_id}, 'mention',
      'Priya Shah mentioned you on “Design pricing page”: @Alex can you check the plan names in the copy before Friday?',
      ${new Date(Date.now() - 3 * 3600_000)})`;
  for (const [project, name, due, titles] of MILESTONES) {
    const [m] = await tx`insert into tb_milestones (workspace_id, project_id, name, due_date)
      values (${ws.workspaceId}, ${projIds.get(project)!}, ${name}, ${day(due)}) returning id`;
    for (const title of titles) await tx`update tb_tasks set milestone_id = ${m.id} where id = ${taskIds.get(title)!}`;
  }
  for (const [task, by] of DEPS) {
    await tx`insert into tb_deps (task_id, blocked_by_id, workspace_id) values (${taskIds.get(task)!}, ${taskIds.get(by)!}, ${ws.workspaceId})`;
  }
  // G7: a goal, a running cycle and an automation rule, so the demo shows them.
  const site = projIds.get("Website relaunch")!;
  const [goal] = await tx`insert into tb_goals (workspace_id, project_id, title, target_date)
    values (${ws.workspaceId}, ${site}, 'Launch the new website', ${day(14)}) returning id`;
  for (const title of ["Design pricing page", "Write homepage copy", "Mobile navigation menu", "Domain and SSL", "Write 3 customer stories"]) {
    await tx`update tb_tasks set goal_id = ${goal!.id} where id = ${taskIds.get(title)!}`;
  }
  const [cycle] = await tx`insert into tb_cycles (workspace_id, project_id, name, starts_on, ends_on)
    values (${ws.workspaceId}, ${site}, 'Sprint 12', ${day(-3)}, ${day(10)}) returning id`;
  for (const title of ["Write homepage copy", "Collect 5 customer logos", "SEO titles and descriptions", "Design pricing page"]) {
    await tx`update tb_tasks set cycle_id = ${cycle!.id} where id = ${taskIds.get(title)!}`;
  }
  const [doneCol] = await tx`select id from tb_columns where project_id = ${site} and is_done order by position limit 1`;
  if (doneCol) await tx`insert into tb_rules (workspace_id, project_id, column_id, action, value) values (${ws.workspaceId}, ${site}, ${doneCol.id}, 'label', 'shipped')`;
  for (const [i, [title, who, body]] of COMMENTS.entries()) {
    await tx`insert into tb_comments (task_id, workspace_id, author_id, author_name, body, created_at)
      values (${taskIds.get(title)!}, ${ws.workspaceId}, ${people[who]!.id}, ${people[who]!.name}, ${body},
        ${new Date(Date.now() - (COMMENTS.length - i) * 3 * 3600_000)})`;
  }
}
