import "server-only";
import type { TransactionSql } from "postgres";
import { sql } from "@p10/core/db.ts";
import { notify } from "@p10/core/notify.ts";
import type { Answers, Field } from "./fields.ts";
import { applyMove, checkRoute, isRStatus, parseTags, R_LABEL, routeResponse, type Route, type RStatus } from "./g14b-rules.ts";

/**
 * G14b server side: routing rules, the response pipeline with approvals, and tags.
 * Rule: inside sql().begin(tx => …) only `tx` is used (the dev pool has one connection).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Tx = TransactionSql<Record<string, unknown>>;

export async function team(ws: string) {
  return (await sql()`select u.id, u.name, m.role from core_members m join core_users u on u.id = m.user_id where m.workspace_id = ${ws} order by u.name`) as unknown as { id: string; name: string; role: string }[];
}

export async function listRoutes(ws: string, formId: string) {
  if (!UUID.test(formId)) return [];
  const rows = await sql()`select id, rule from ff_routes where workspace_id = ${ws} and form_id = ${formId} order by position, created_at`;
  return rows.map((r) => ({ ...(r.rule as Omit<Route, "id">), id: r.id as string })) as Route[];
}

export async function addRoute(ws: string, formId: string, raw: { field: string; op: string; value: string; assignTo: string; tag: string; approval: boolean }) {
  if (!UUID.test(formId)) return { error: "Form not found." };
  const [f] = await sql()`select fields from ff_forms where id = ${formId} and workspace_id = ${ws}`;
  if (!f) return { error: "Form not found." };
  const members = (await team(ws)).map((m) => m.id);
  const r = checkRoute(raw, f.fields as Field[], members);
  if ("error" in r) return r;
  const [{ c }] = await sql()`select count(*)::int as c from ff_routes where form_id = ${formId}`;
  if (c >= 20) return { error: "Up to 20 rules per form." };
  await sql()`insert into ff_routes (workspace_id, form_id, position, rule) values (${ws}, ${formId}, ${c}, ${sql().json(r.route as never)})`;
  return { ok: true as const };
}

export async function deleteRoute(ws: string, id: string) {
  if (!UUID.test(id)) return;
  await sql()`delete from ff_routes where id = ${id} and workspace_id = ${ws}`;
}

/** Runs inside the submit transaction: applies the form's rules to the new response and writes the history line. */
export async function routeNew(tx: Tx, ws: string, formId: string, submissionId: string, answers: Answers) {
  const rows = await tx`select id, rule from ff_routes where form_id = ${formId} order by position, created_at`;
  const routes = rows.map((r) => ({ ...(r.rule as Omit<Route, "id">), id: r.id as string })) as Route[];
  const out = routeResponse(routes, answers);
  let assignee = out.assignTo;
  if (assignee) {
    const [m] = await tx`select 1 from core_members where workspace_id = ${ws} and user_id = ${assignee}`;
    if (!m) assignee = null; // the person left the workspace after the rule was made
  }
  await tx`update ff_submissions set status = ${out.status}, tags = ${out.tags}, assignee_id = ${assignee} where id = ${submissionId}`;
  if (out.matched.length) {
    const [u] = assignee ? await tx`select name from core_users where id = ${assignee}` : [];
    const body = [`${out.matched.length} rule${out.matched.length === 1 ? "" : "s"} matched`, out.tags.length && `tags: ${out.tags.join(", ")}`,
      u && `assigned to ${u.name}`, out.status === "in_review" && "needs approval"].filter(Boolean).join(" · ");
    await tx`insert into ff_response_events (workspace_id, submission_id, actor, kind, body) values (${ws}, ${submissionId}, 'Routing rules', 'routed', ${body})`;
  }
  return { ...out, assignTo: assignee };
}

export type ResponseRow = {
  id: string; number: number; answers: Answers; created_at: Date; status: RStatus; tags: string[];
  assignee_id: string | null; assignee_name: string | null; submitted_by: string | null; submitted_by_name: string | null;
};

export async function getResponse(ws: string, formId: string, number: number) {
  if (!UUID.test(formId) || !Number.isInteger(number)) return null;
  const [r] = await sql()`select s.id, s.number, s.answers, s.created_at, s.status, s.tags, s.assignee_id, a.name as assignee_name,
      s.submitted_by, b.name as submitted_by_name
    from ff_submissions s left join core_users a on a.id = s.assignee_id left join core_users b on b.id = s.submitted_by
    where s.workspace_id = ${ws} and s.form_id = ${formId} and s.number = ${number}`;
  if (!r) return null;
  const events = await sql()`select id, actor, kind, body, created_at from ff_response_events where submission_id = ${r.id} order by id`;
  return { row: r as unknown as ResponseRow, events: events as unknown as { id: number; actor: string; kind: string; body: string; created_at: Date }[] };
}

type Who = { userId: string; name: string; role: string };

/** One step of the pipeline (row locked, so two people cannot decide the same response at once). */
export async function moveResponse(ws: string, who: Who, id: string, move: string, note: string) {
  if (!UUID.test(id)) return { error: "Response not found." };
  const done = await sql().begin(async (tx) => {
    const [r] = await tx`select s.id, s.status, s.assignee_id, s.submitted_by, s.number, s.form_id, f.title
      from ff_submissions s join ff_forms f on f.id = s.form_id where s.id = ${id} and s.workspace_id = ${ws} for update of s`;
    if (!r) return { error: "Response not found." };
    if (!isRStatus(r.status)) return { error: "Unknown status." };
    const m = applyMove({ status: r.status, move, role: who.role, userId: who.userId, assigneeId: r.assignee_id as string | null, note, submittedBy: r.submitted_by as string | null });
    if ("error" in m) return m;
    await tx`update ff_submissions set status = ${m.to} where id = ${id}`;
    const text = `${R_LABEL[r.status as RStatus]} → ${R_LABEL[m.to]}${note.trim() ? `: ${note.trim().slice(0, 500)}` : ""}`;
    await tx`insert into ff_response_events (workspace_id, submission_id, actor, kind, body) values (${ws}, ${id}, ${who.name}, 'status', ${text})`;
    return { ok: true as const, to: m.to, assignee: r.assignee_id as string | null, number: r.number as number, formId: r.form_id as string, title: r.title as string };
  });
  // Asking for approval tells the approver (or every manager when nobody is assigned).
  if ("ok" in done && done.to === "in_review") {
    await notify("formforge", ws, { to: done.assignee ? [done.assignee] : "all", except: who.userId, kind: "response", href: `/app/f/${done.formId}/r/${done.number}`,
      body: `Response #${done.number} to “${done.title}” needs your approval.` }).catch(() => {});
  }
  return done;
}

export async function assignResponse(ws: string, who: Who, id: string, userId: string) {
  if (!UUID.test(id)) return { error: "Response not found." };
  const to = userId || null;
  if (to && !(await team(ws)).some((m) => m.id === to)) return { error: "That person is not in this workspace." };
  return sql().begin(async (tx) => {
    const [r] = await tx`select assignee_id from ff_submissions where id = ${id} and workspace_id = ${ws} for update`;
    if (!r) return { error: "Response not found." };
    if ((r.assignee_id ?? null) === to) return { ok: true as const, changed: false };
    await tx`update ff_submissions set assignee_id = ${to} where id = ${id}`;
    const [u] = to ? await tx`select name from core_users where id = ${to}` : [];
    await tx`insert into ff_response_events (workspace_id, submission_id, actor, kind, body) values (${ws}, ${id}, ${who.name}, 'assign', ${u ? `assigned to ${u.name}` : "unassigned"})`;
    return { ok: true as const, changed: true };
  });
}

export async function setTags(ws: string, who: Who, id: string, input: string) {
  if (!UUID.test(id)) return { error: "Response not found." };
  const tags = parseTags(input);
  if (!Array.isArray(tags)) return tags;
  return sql().begin(async (tx) => {
    const [r] = await tx`select tags from ff_submissions where id = ${id} and workspace_id = ${ws} for update`;
    if (!r) return { error: "Response not found." };
    const before = r.tags as string[];
    const added = tags.filter((t) => !before.includes(t));
    const removed = before.filter((t) => !tags.includes(t));
    if (!added.length && !removed.length) return { ok: true as const, changed: false };
    await tx`update ff_submissions set tags = ${tags} where id = ${id}`;
    await tx`insert into ff_response_events (workspace_id, submission_id, actor, kind, body)
      values (${ws}, ${id}, ${who.name}, 'tags', ${[added.length && `added ${added.join(", ")}`, removed.length && `removed ${removed.join(", ")}`].filter(Boolean).join("; ")})`;
    return { ok: true as const, changed: true };
  });
}

/** Tag and status counts for a form's filter chips. */
export async function pipelineCounts(ws: string, formId: string) {
  const s = await sql()`select status, count(*)::int as n from ff_submissions where workspace_id = ${ws} and form_id = ${formId} group by status`;
  const t = await sql()`select unnest(tags) as tag, count(*)::int as n from ff_submissions where workspace_id = ${ws} and form_id = ${formId} group by 1 order by 2 desc, 1 limit 20`;
  return { status: Object.fromEntries(s.map((r) => [r.status, r.n])) as Partial<Record<RStatus, number>>, tags: t as unknown as { tag: string; n: number }[] };
}
