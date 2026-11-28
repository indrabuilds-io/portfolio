import "server-only";
import { cleanPageUrl, redact } from "./g13-rules.ts";
import { randomBytes, randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { sql, type Sql } from "@p10/core/db.ts";
import { storage } from "@p10/core/storage.ts";
import { detectType, MAX_FILES, safeName } from "./filetype.ts";
import {
  applyMove,
  isMove,
  isPriority,
  parseRef,
  PRIORITY_LABEL,
  suggestKey,
  validKey,
  type Priority,
  type Resolution,
  type Status,
} from "./flow.ts";
import { SEVERITY_LABEL, isRegressionOnReopen, isSeverity, parseLabels, upcomingRelease, type Release, type Severity } from "./meta.ts";
import { notify } from "@p10/core/notify.ts";

/**
 * Every team query is scoped to the signed-in workspace.
 * The public report form only knows a project's secret report link.
 * Rule: inside sql().begin(tx => …) only `tx` is used (the dev pool has one connection).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
type Db = Sql | TransactionSql<Record<string, unknown>>;
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);
export const newToken = () => randomBytes(18).toString("base64url");

export type Project = { id: string; workspace_id: string; name: string; key: string; color: string; report_token: string; created_at: Date };
export type BugRow = {
  id: string; number: number; key: string; color: string; title: string; priority: Priority; status: Status;
  resolution: Resolution | null; assignee_id: string | null; assignee_name: string | null; reporter_name: string;
  from_form: boolean; created_at: Date; updated_at: Date; files: number; comments: number; thumb_id: string | null;
  severity: Severity; labels: string[]; regression: boolean;
};
export type FileRow = { id: string; name: string; mime: string; size_bytes: number; uploader_name: string; created_at: Date };
export type EventRow = { id: number; actor: string; kind: string; body: string; created_at: Date };
export type Upload = { name: string; bytes: Uint8Array };

// ---------- Projects ----------

export async function listProjects(ws: string) {
  const rows = await sql()`select p.*,
      (select count(*)::int from bb_bugs b where b.project_id = p.id and b.status <> 'closed') as open,
      (select count(*)::int from bb_bugs b where b.project_id = p.id and b.status <> 'closed' and b.priority = 'critical') as critical,
      (select count(*)::int from bb_bugs b where b.project_id = p.id and b.from_form) as from_form,
      (select count(*)::int from bb_bugs b where b.project_id = p.id) as total
    from bb_projects p where p.workspace_id = ${ws} order by p.created_at`;
  return rows as unknown as (Project & { open: number; critical: number; from_form: number; total: number })[];
}

export async function createProject(ws: string, input: { name: string; key: string; color: string }) {
  const name = clean(input.name, 60);
  if (!name) return { error: "Please name the project." };
  const key = (clean(input.key, 6) || suggestKey(name)).toUpperCase();
  if (!validKey(key)) return { error: "The key needs 2–6 letters or digits and must start with a letter (e.g. WEB)." };
  const [taken] = await sql()`select 1 from bb_projects where workspace_id = ${ws} and key = ${key}`;
  if (taken) return { error: `The key ${key} is already used by another project.` };
  const color = /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : "#dc2626";
  const [p] = await sql()`insert into bb_projects (workspace_id, name, key, color, report_token)
    values (${ws}, ${name}, ${key}, ${color}, ${newToken()}) returning id`;
  return { id: p.id as string, key };
}

export async function regenerateReportLink(ws: string, projectId: string) {
  if (!isUuid(projectId)) return;
  await sql()`update bb_projects set report_token = ${newToken()} where id = ${projectId} and workspace_id = ${ws}`;
}

export async function projectByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const [p] = await sql()`select p.*, w.name as workspace_name from bb_projects p
    join core_workspaces w on w.id = p.workspace_id where p.report_token = ${token}`;
  return (p ?? null) as (Project & { workspace_name: string }) | null;
}

// ---------- Team ----------

export async function members(ws: string) {
  const rows = await sql()`select u.id, u.name,
      (select count(*)::int from bb_bugs b where b.assignee_id = u.id and b.workspace_id = ${ws} and b.status in ('new','in_progress')) as open_count,
      (select count(*)::int from bb_bugs b where b.assignee_id = u.id and b.workspace_id = ${ws} and b.status = 'fixed') as fixed_count
    from core_members m join core_users u on u.id = m.user_id
    where m.workspace_id = ${ws} order by u.name`;
  return rows as unknown as { id: string; name: string; open_count: number; fixed_count: number }[];
}

async function isMember(db: Db, ws: string, userId: string) {
  if (!isUuid(userId)) return false;
  const [m] = await db`select 1 from core_members where workspace_id = ${ws} and user_id = ${userId}`;
  return !!m;
}

// ---------- Bug list ----------

export const VIEWS = {
  open: "Open bugs",
  mine: "Assigned to me",
  unassigned: "Unassigned",
  verify: "Waiting for a check",
  closed: "Closed",
  all: "All bugs",
} as const;
export type View = keyof typeof VIEWS;
export const isView = (v: unknown): v is View => typeof v === "string" && v in VIEWS;

export async function listBugs(ws: string, me: string, f: { view: View; q: string; priority: string; project: string; sort: string; severity?: string; label?: string; regression?: string }) {
  const db = sql();
  const view = f.view;
  const where = [db`b.workspace_id = ${ws}`];
  if (view === "open") where.push(db`b.status in ('new','in_progress')`);
  if (view === "mine") where.push(db`b.assignee_id = ${me} and b.status <> 'closed'`);
  if (view === "unassigned") where.push(db`b.assignee_id is null and b.status <> 'closed'`);
  if (view === "verify") where.push(db`b.status = 'fixed'`);
  if (view === "closed") where.push(db`b.status = 'closed'`);
  if (isPriority(f.priority)) where.push(db`b.priority = ${f.priority}`);
  if (isUuid(f.project)) where.push(db`b.project_id = ${f.project}`);
  if (isSeverity(f.severity)) where.push(db`b.severity = ${f.severity}`);
  if (f.label && /^[a-z0-9-]{1,24}$/.test(f.label)) where.push(db`${f.label} = any(b.labels)`);
  if (f.regression === "1") where.push(db`b.regression`);
  const q = f.q.trim().slice(0, 100);
  if (q) {
    const ref = parseRef(q);
    if (ref) where.push(db`(p.key = ${ref.key} and b.number = ${ref.number})`);
    else {
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push(db`(b.title ilike ${like} or b.description ilike ${like} or b.reporter_name ilike ${like})`);
    }
  }
  const order =
    f.sort === "newest" ? db`b.created_at desc`
    : f.sort === "updated" ? db`b.updated_at desc`
    : db`case b.priority when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end, b.updated_at desc`;
  const cond = where.reduce((a, c) => db`${a} and ${c}`);
  const rows = await db`select b.id, b.number, p.key, p.color, b.title, b.priority, b.status, b.resolution, b.assignee_id,
      u.name as assignee_name, b.reporter_name, b.from_form, b.created_at, b.updated_at, b.severity, b.labels, b.regression,
      (select count(*)::int from bb_files x where x.bug_id = b.id) as files,
      (select count(*)::int from bb_events e where e.bug_id = b.id and e.kind = 'comment') as comments,
      (select x.id from bb_files x where x.bug_id = b.id and x.mime like 'image/%' order by x.created_at limit 1) as thumb_id
    from bb_bugs b join bb_projects p on p.id = b.project_id left join core_users u on u.id = b.assignee_id
    where ${cond} order by ${order} limit 200`;
  return rows as unknown as BugRow[];
}

export async function viewCounts(ws: string, me: string) {
  const [c] = await sql()`select
      count(*) filter (where status in ('new','in_progress'))::int as open,
      count(*) filter (where assignee_id = ${me} and status <> 'closed')::int as mine,
      count(*) filter (where assignee_id is null and status <> 'closed')::int as unassigned,
      count(*) filter (where status = 'fixed')::int as verify,
      count(*) filter (where status = 'closed')::int as closed,
      count(*)::int as "all",
      count(*) filter (where status <> 'closed' and priority = 'critical')::int as critical
    from bb_bugs where workspace_id = ${ws}`;
  return c as unknown as Record<View | "critical", number>;
}

// ---------- One bug ----------

export async function getBug(ws: string, ref: string) {
  const r = parseRef(ref);
  if (!r) return null;
  const [b] = await sql()`select b.*, p.key, p.name as project_name, p.color, u.name as assignee_name,
      d.number as dup_number, dp.key as dup_key, d.title as dup_title, fr.version as found_version, xr.version as fixed_version
    from bb_bugs b join bb_projects p on p.id = b.project_id
    left join bb_releases fr on fr.id = b.found_in left join bb_releases xr on xr.id = b.fixed_in
    left join core_users u on u.id = b.assignee_id
    left join bb_bugs d on d.id = b.duplicate_of left join bb_projects dp on dp.id = d.project_id
    where b.workspace_id = ${ws} and p.key = ${r.key} and b.number = ${r.number}`;
  if (!b) return null;
  const [files, events] = await Promise.all([
    sql()`select id, name, mime, size_bytes, uploader_name, created_at from bb_files where bug_id = ${b.id} order by created_at, id`,
    sql()`select id, actor, kind, body, created_at from bb_events where bug_id = ${b.id} order by created_at, id`,
  ]);
  return {
    bug: b as unknown as BugRow & {
      project_id: string; project_name: string; description: string; steps: string; expected: string; actual: string;
      environment: string; reporter_email: string; closed_at: Date | null; page_url: string; console_log: string; network_log: string; dup_number: number | null; dup_key: string | null; dup_title: string | null;
      found_in: string | null; fixed_in: string | null; found_version: string | null; fixed_version: string | null;
    },
    files: files as unknown as FileRow[],
    events: events as unknown as EventRow[],
  };
}

/** Checks and stores uploads. Returns stored rows to insert, or the first problem found (nothing is stored then). */
async function storeUploads(ws: string, uploads: Upload[]) {
  if (uploads.length > MAX_FILES) return { error: `You can attach up to ${MAX_FILES} files at once.` };
  const checked: { name: string; mime: string; bytes: Uint8Array }[] = [];
  for (const u of uploads) {
    const name = safeName(u.name);
    const t = detectType(name, u.bytes);
    if ("error" in t) return { error: `${name}: ${t.error}` };
    checked.push({ name, mime: t.mime, bytes: u.bytes });
  }
  const store = storage("bugboard");
  const stored: { name: string; mime: string; size: number; key: string }[] = [];
  for (const c of checked) {
    const key = `${ws}/${randomUUID()}`;
    await store.put(key, c.bytes, c.mime);
    stored.push({ name: c.name, mime: c.mime, size: c.bytes.byteLength, key });
  }
  return { stored };
}

async function removeStored(keys: string[]) {
  const store = storage("bugboard");
  for (const k of keys) await store.remove(k).catch(() => {});
}

type NewBug = {
  projectId: string; title: string; description: string; steps: string; expected: string; actual: string;
  environment: string; priority: string; assigneeId: string; reporterName: string; reporterEmail: string; fromForm: boolean;
  severity?: string; labels?: string; foundIn?: string;
  /** G13: where it happened, and pasted console/network text (secrets are removed here, before saving). */
  pageUrl?: string; consoleLog?: string; networkLog?: string;
};

export function validateBug(input: { title: string; description: string; steps: string }) {
  if (!clean(input.title, 160)) return "Please give the bug a short title.";
  if (clean(input.title, 400).length > 160) return "Keep the title under 160 characters.";
  if (!clean(input.description, 8000) && !clean(input.steps, 8000)) return "Please describe what went wrong or how to make it happen.";
  return null;
}

/** Creates a bug with its next number in the project (WEB-13), attached files and the first history line. */
export async function createBug(ws: string, input: NewBug, uploads: Upload[]) {
  const problem = validateBug(input);
  if (problem) return { error: problem };
  if (!isUuid(input.projectId)) return { error: "Choose a project." };
  const labels = parseLabels(input.labels ?? "");
  if (!Array.isArray(labels)) return { error: labels.error };
  const page = cleanPageUrl(input.pageUrl ?? "");
  if ("error" in page) return { error: page.error };
  if ((input.consoleLog ?? "").length > 20000 || (input.networkLog ?? "").length > 20000) return { error: "Paste up to 20,000 characters of console or network text." };
  const consoleLog = redact(input.consoleLog ?? "").text.trim();
  const networkLog = redact(input.networkLog ?? "").text.trim();
  const up = await storeUploads(ws, uploads);
  if ("error" in up) return { error: up.error! };
  const files = up.stored!;
  try {
    return await sql().begin(async (tx) => {
      const [p] = await tx`update bb_projects set next_number = next_number + 1
        where id = ${input.projectId} and workspace_id = ${ws} returning key, next_number - 1 as number`;
      if (!p) throw new UserError("Choose a project.");
      const assignee = input.assigneeId && (await isMember(tx, ws, input.assigneeId)) ? input.assigneeId : null;
      const priority = isPriority(input.priority) ? input.priority : "medium";
      const severity = isSeverity(input.severity) ? input.severity : "major";
      let foundIn: string | null = null;
      if (input.foundIn && isUuid(input.foundIn)) {
        const [r] = await tx`select id from bb_releases where id = ${input.foundIn} and project_id = ${input.projectId} and workspace_id = ${ws}`;
        if (!r) throw new UserError("That release belongs to another project.");
        foundIn = r.id as string;
      }
      const [b] = await tx`insert into bb_bugs (workspace_id, project_id, number, title, description, steps, expected, actual, environment,
          priority, assignee_id, reporter_name, reporter_email, from_form, severity, labels, found_in, page_url, console_log, network_log)
        values (${ws}, ${input.projectId}, ${p.number}, ${clean(input.title, 160)}, ${clean(input.description, 8000)},
          ${clean(input.steps, 8000)}, ${clean(input.expected, 2000)}, ${clean(input.actual, 2000)}, ${clean(input.environment, 300)},
          ${priority}, ${assignee}, ${clean(input.reporterName, 80) || "Someone"}, ${clean(input.reporterEmail, 160).toLowerCase()}, ${input.fromForm},
          ${severity}, ${labels}, ${foundIn}, ${page.url}, ${consoleLog}, ${networkLog})
        returning id`;
      const who = clean(input.reporterName, 80) || "Someone";
      await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body)
        values (${ws}, ${b.id}, ${who}, 'created', ${input.fromForm ? "reported it with the public form" : "reported it"})`;
      for (const f of files) {
        await tx`insert into bb_files (workspace_id, bug_id, name, mime, size_bytes, storage_key, uploader_name)
          values (${ws}, ${b.id}, ${f.name}, ${f.mime}, ${f.size}, ${f.key}, ${who})`;
      }
      if (assignee) {
        const [u] = await tx`select name from core_users where id = ${assignee}`;
        await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body) values (${ws}, ${b.id}, ${who}, 'assign', ${`assigned it to ${u?.name}`})`;
      }
      return { id: b.id as string, ref: `${p.key}-${p.number}` };
    });
  } catch (e) {
    await removeStored(files.map((f) => f.key));
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
}

class UserError extends Error {}

async function bugById(db: Db, ws: string, bugId: string, lock = false) {
  if (!isUuid(bugId)) return null;
  const [b] = lock
    ? await db`select b.id, b.status, b.assignee_id, b.priority, b.title, p.key, b.number, b.resolution, b.project_id, b.severity, b.labels,
          b.found_in, b.fixed_in, b.regression from bb_bugs b join bb_projects p on p.id = b.project_id
        where b.id = ${bugId} and b.workspace_id = ${ws} for update of b`
    : await db`select b.id, b.status, b.assignee_id, b.priority, b.title, p.key, b.number, b.resolution, b.project_id, b.severity, b.labels,
          b.found_in, b.fixed_in, b.regression from bb_bugs b join bb_projects p on p.id = b.project_id
        where b.id = ${bugId} and b.workspace_id = ${ws}`;
  return (b ?? null) as {
    id: string; status: Status; assignee_id: string | null; priority: Priority; title: string; key: string; number: number;
    resolution: Resolution | null; project_id: string; severity: Severity; labels: string[]; found_in: string | null; fixed_in: string | null; regression: boolean;
  } | null;
}

/** One step of the resolution flow (see lib/flow.ts). Row is locked so two people cannot both move it. */
export async function moveBug(ws: string, actor: { id: string; name: string },
  input: { bugId: string; move: string; comment: string; resolution: string; duplicateRef: string }) {
  if (!isMove(input.move)) return { error: "Unknown action." };
  const move = input.move;
  return sql().begin(async (tx) => {
    const b = await bugById(tx, ws, input.bugId, true);
    if (!b) return { error: "Bug not found." };
    let duplicateOf: string | null = null;
    if (input.resolution === "duplicate" && input.duplicateRef.trim()) {
      const r = parseRef(input.duplicateRef);
      if (!r) return { error: "Enter the bug this one duplicates, e.g. WEB-12." };
      const [d] = await tx`select b.id from bb_bugs b join bb_projects p on p.id = b.project_id
        where b.workspace_id = ${ws} and p.key = ${r.key} and b.number = ${r.number}`;
      if (!d) return { error: `There is no bug ${r.key}-${r.number}.` };
      duplicateOf = d.id as string;
    }
    const next = applyMove({
      status: b.status, move, assigneeId: b.assignee_id, actorId: actor.id, comment: input.comment,
      resolution: input.resolution, duplicateOf, bugId: b.id,
    });
    if ("error" in next) return { error: next.error };
    await tx`update bb_bugs set status = ${next.status}, resolution = ${next.resolution}, assignee_id = ${next.assigneeId},
        duplicate_of = ${next.duplicateOf}, updated_at = now(), closed_at = ${next.status === "closed" ? new Date() : null}
      where id = ${b.id}`;
    let text = next.text;
    if (next.duplicateOf) {
      const [d] = await tx`select p.key, b.number from bb_bugs b join bb_projects p on p.id = b.project_id where b.id = ${next.duplicateOf}`;
      text = `closed it as a duplicate of ${d.key}-${d.number}`;
    }
    await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body) values (${ws}, ${b.id}, ${actor.name}, 'status', ${text})`;
    // A verified fix that shipped and broke again is a regression.
    const [shipped] = b.fixed_in ? await tx`select version, released_on is not null and released_on <= current_date as shipped from bb_releases where id = ${b.fixed_in}` : [];
    if (move === "reopen" && isRegressionOnReopen(b, !!shipped?.shipped) && !b.regression) {
      const r = shipped;
      await tx`update bb_bugs set regression = true where id = ${b.id}`;
      await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body)
        values (${ws}, ${b.id}, ${actor.name}, 'regression', ${`flagged it as a regression: it was fixed in ${b.key} ${r?.version ?? ""}`.trim()})`;
    }
    // A fix ships in the next release, unless someone already chose one.
    if (move === "fixed" && !b.fixed_in) {
      const rels = await tx`select id, project_id, version, to_char(released_on, 'YYYY-MM-DD') as released_on from bb_releases where project_id = ${b.project_id}`;
      const up = upcomingRelease(rels as unknown as Release[], b.project_id, new Date().toISOString().slice(0, 10));
      if (up) {
        await tx`update bb_bugs set fixed_in = ${up.id} where id = ${b.id}`;
        await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body) values (${ws}, ${b.id}, ${actor.name}, 'release', ${`set Fixed in to ${b.key} ${up.version}`})`;
      }
    }
    if (next.assigneeId !== b.assignee_id && next.assigneeId) {
      await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body) values (${ws}, ${b.id}, ${actor.name}, 'assign', 'took it')`;
    }
    const comment = clean(input.comment, 8000);
    if (comment) await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body) values (${ws}, ${b.id}, ${actor.name}, 'comment', ${comment})`;
    return { ok: true as const, status: next.status };
  });
}

export async function updateBugMeta(ws: string, actor: string, input: {
  bugId: string; assigneeId: string; priority: string;
  severity?: string; labels?: string; foundIn?: string; fixedIn?: string; regression?: boolean;
}) {
  return sql().begin(async (tx) => {
    const b = await bugById(tx, ws, input.bugId, true);
    if (!b) return { error: "Bug not found." };
    const assignee = input.assigneeId === "" ? null : input.assigneeId;
    if (assignee && !(await isMember(tx, ws, assignee))) return { error: "That person is not on your team." };
    const priority = isPriority(input.priority) ? input.priority : b.priority;
    const severity = input.severity !== undefined && isSeverity(input.severity) ? input.severity : b.severity;
    const parsed = input.labels === undefined ? b.labels : parseLabels(input.labels);
    if (!Array.isArray(parsed)) return { error: parsed.error };
    const rel = async (v: string | undefined, cur: string | null) => {
      if (v === undefined) return { id: cur };
      if (v === "") return { id: null };
      if (!isUuid(v)) return { error: "Release not found." };
      const [r] = await tx`select id from bb_releases where id = ${v} and project_id = ${b.project_id} and workspace_id = ${ws}`;
      return r ? { id: r.id as string } : { error: "That release belongs to another project." };
    };
    const found = await rel(input.foundIn, b.found_in);
    const fixedR = await rel(input.fixedIn, b.fixed_in);
    if ("error" in found) return { error: found.error! };
    if ("error" in fixedR) return { error: fixedR.error! };
    const regression = input.regression ?? b.regression;
    const ev = (kind: string, body: string) => tx`insert into bb_events (workspace_id, bug_id, actor, kind, body) values (${ws}, ${b.id}, ${actor}, ${kind}, ${body})`;
    const version = async (id: string | null) => (id ? ((await tx`select version from bb_releases where id = ${id}`)[0]?.version as string) : null);
    let changed = false;
    if (severity !== b.severity) { await ev("severity", `changed severity from ${SEVERITY_LABEL[b.severity]} to ${SEVERITY_LABEL[severity]}`); changed = true; }
    if (parsed.join(",") !== b.labels.join(",")) { await ev("labels", parsed.length ? `set labels: ${parsed.join(", ")}` : "removed all labels"); changed = true; }
    if (found.id !== b.found_in) { const v = await version(found.id!); await ev("release", v ? `set Found in to ${b.key} ${v}` : "cleared Found in"); changed = true; }
    if (fixedR.id !== b.fixed_in) { const v = await version(fixedR.id!); await ev("release", v ? `set Fixed in to ${b.key} ${v}` : "cleared Fixed in"); changed = true; }
    if (regression !== b.regression) { await ev("regression", regression ? "flagged it as a regression" : "removed the regression flag"); changed = true; }
    if (changed) await tx`update bb_bugs set severity = ${severity}, labels = ${parsed}, found_in = ${found.id!}, fixed_in = ${fixedR.id!},
      regression = ${regression}, updated_at = now() where id = ${b.id}`;
    if (assignee !== b.assignee_id) {
      const [u] = assignee ? await tx`select name from core_users where id = ${assignee}` : [];
      await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body)
        values (${ws}, ${b.id}, ${actor}, 'assign', ${u ? `assigned it to ${u.name}` : "removed the assignee"})`;
      if (assignee) {
        const [pr] = await tx`select key from bb_projects where id = ${b.project_id}`;
        const ref = `${pr?.key}-${b.number}`;
        await notify("bugboard", ws, { db: tx, to: [assignee], kind: "assigned", href: `/app/b/${ref}`, body: `${actor} assigned you ${ref} “${b.title}”.` });
      }
      changed = true;
    }
    if (priority !== b.priority) {
      await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body)
        values (${ws}, ${b.id}, ${actor}, 'priority', ${`changed priority from ${PRIORITY_LABEL[b.priority]} to ${PRIORITY_LABEL[priority]}`})`;
      changed = true;
    }
    if (changed) await tx`update bb_bugs set assignee_id = ${assignee}, priority = ${priority}, updated_at = now() where id = ${b.id}`;
    return { ok: true as const, changed };
  });
}

/** undefined = no such bug; null = unassigned. */
export async function currentAssignee(ws: string, bugId: string) {
  if (!isUuid(bugId)) return undefined;
  const [b] = await sql()`select assignee_id from bb_bugs where id = ${bugId} and workspace_id = ${ws}`;
  return b ? ((b.assignee_id as string | null) ?? null) : undefined;
}

export async function addComment(ws: string, actor: string, bugId: string, body: string) {
  const text = clean(body, 8000);
  if (!text) return { error: "Write a comment first." };
  const b = await bugById(sql(), ws, bugId);
  if (!b) return { error: "Bug not found." };
  await sql().begin(async (tx) => {
    await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body) values (${ws}, ${b.id}, ${actor}, 'comment', ${text})`;
    await tx`update bb_bugs set updated_at = now() where id = ${b.id}`;
  });
  return { ok: true as const };
}

export async function addFiles(ws: string, actor: string, bugId: string, uploads: Upload[]) {
  const b = await bugById(sql(), ws, bugId);
  if (!b) return { error: "Bug not found." };
  if (!uploads.length) return { error: "Choose a file first." };
  const up = await storeUploads(ws, uploads);
  if ("error" in up) return { error: up.error! };
  const files = up.stored!;
  await sql().begin(async (tx) => {
    for (const f of files) {
      await tx`insert into bb_files (workspace_id, bug_id, name, mime, size_bytes, storage_key, uploader_name)
        values (${ws}, ${b.id}, ${f.name}, ${f.mime}, ${f.size}, ${f.key}, ${actor})`;
    }
    await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body)
      values (${ws}, ${b.id}, ${actor}, 'file', ${`attached ${files.map((f) => f.name).join(", ")}`})`;
    await tx`update bb_bugs set updated_at = now() where id = ${b.id}`;
  });
  return { ok: files.length };
}

export async function fileForTeam(ws: string, fileId: string) {
  if (!isUuid(fileId)) return null;
  const [f] = await sql()`select id, name, mime, storage_key from bb_files where id = ${fileId} and workspace_id = ${ws}`;
  return (f ?? null) as { id: string; name: string; mime: string; storage_key: string } | null;
}

// ---------- Overview ----------

export async function overview(ws: string) {
  const [k] = await sql()`select
      count(*) filter (where status <> 'closed')::int as open,
      count(*) filter (where status <> 'closed' and priority = 'critical')::int as critical,
      count(*) filter (where status = 'fixed')::int as verify,
      count(*) filter (where status = 'closed' and closed_at > now() - interval '7 days')::int as closed_week,
      count(*) filter (where created_at > now() - interval '7 days')::int as new_week,
      coalesce(round(extract(epoch from avg(closed_at - created_at) filter (where resolution = 'fixed')) / 3600), 0)::int as avg_fix_hours
    from bb_bugs where workspace_id = ${ws}`;
  const byPriority = await sql()`select priority, count(*)::int as n from bb_bugs
    where workspace_id = ${ws} and status <> 'closed' group by priority`;
  const byStatus = await sql()`select status, count(*)::int as n from bb_bugs where workspace_id = ${ws} group by status`;
  const days = await sql()`select to_char(d, 'YYYY-MM-DD') as day,
      (select count(*)::int from bb_bugs b where b.workspace_id = ${ws} and b.created_at::date = d::date) as opened,
      (select count(*)::int from bb_bugs b where b.workspace_id = ${ws} and b.closed_at::date = d::date) as closed
    from generate_series(current_date - 13, current_date, interval '1 day') d order by d`;
  return {
    k: k as unknown as { open: number; critical: number; verify: number; closed_week: number; new_week: number; avg_fix_hours: number },
    byPriority: Object.fromEntries(byPriority.map((r) => [r.priority, r.n])) as Partial<Record<Priority, number>>,
    byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.n])) as Partial<Record<Status, number>>,
    days: days as unknown as { day: string; opened: number; closed: number }[],
  };
}
