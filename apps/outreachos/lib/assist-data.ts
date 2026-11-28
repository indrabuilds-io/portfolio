import "server-only";
import { sql } from "@p10/core/db.ts";
import { checkClaims, classifyReply, coverLetter, shortMessage, type Offer, resumeDraft, replyDraft, placeholders } from "./assist.ts";
import { getJob, getProfile, isUuid, matchContext } from "./data.ts";
import { matchJob } from "./match.ts";

/** Drafts, replies, prep notes and offers. Every query is scoped to the workspace. Nothing here sends anything. */
const clean = (s: string, max: number) => String(s ?? "").replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim().slice(0, max);
type Kind = "cover_letter" | "message" | "resume" | "reply";
const isKind = (k: unknown): k is Kind => k === "cover_letter" || k === "message" || k === "resume" || k === "reply";

export type Draft = { kind: Kind; body: string; approved_at: Date | null; updated_at: Date; warnings: string[] };

async function claimsFor(ws: string, body: string) {
  const ctx = await matchContext(ws);
  return checkClaims(body, ctx.skills.filter((s) => s.level !== "learning").map((s) => s.name), ctx.projects.map((p) => p.name));
}

export async function getDrafts(ws: string, jobId: string) {
  if (!isUuid(jobId)) return [];
  const rows = await sql()`select kind, body, approved_at, updated_at from oo_drafts where job_id = ${jobId} and workspace_id = ${ws}`;
  return Promise.all(rows.map(async (r) => ({ ...(r as unknown as Draft), warnings: await claimsFor(ws, r.body as string) })));
}

/** Writes a fresh draft from the profile and the job match (built-in, uses only your own facts). */
export async function generateDraft(ws: string, jobId: string, kind: string) {
  if (!isKind(kind)) return { error: "Unknown draft." };
  const job = await getJob(ws, jobId);
  if (!job) return { error: "Job not found." };
  const [p, ctx] = await Promise.all([getProfile(ws), matchContext(ws)]);
  const m = matchJob({ job, ...ctx });
  let body: string;
  if (kind === "reply") {
    const [last] = await sql()`select body from oo_replies where job_id = ${job.id} and workspace_id = ${ws} order by received_at desc limit 1`;
    if (!last) return { error: "Log their reply first, then write an answer to it." };
    const d = replyDraft(p, job, classifyReply(last.body as string, job.company).kind);
    if (!d) return { error: "Their latest message does not need an answer (an auto-reply, or not clear). Read it and decide yourself." };
    body = d;
  } else body = kind === "cover_letter" ? coverLetter(p, job, m) : kind === "resume" ? resumeDraft(p, job, m) : shortMessage(p, job, m);
  await upsert(ws, job.id, kind, body);
  return { ok: true as const };
}

async function upsert(ws: string, jobId: string, kind: Kind, body: string) {
  await sql()`insert into oo_drafts (workspace_id, job_id, kind, body) values (${ws}, ${jobId}, ${kind}, ${body})
    on conflict (job_id, kind) do update set body = excluded.body, approved_at = null, updated_at = now()`;
}

/** Saving an edit always removes the approval: you approve the exact text you will send yourself. */
export async function saveDraft(ws: string, jobId: string, kind: string, body: string) {
  if (!isKind(kind) || !isUuid(jobId)) return { error: "Unknown draft." };
  const text = clean(body, 8000);
  if (text.length < 20) return { error: "The draft is too short." };
  const [j] = await sql()`select 1 from oo_jobs where id = ${jobId} and workspace_id = ${ws}`;
  if (!j) return { error: "Job not found." };
  await upsert(ws, jobId, kind, text);
  return { ok: true as const };
}

/** Approval is refused while the claims check still flags something. */
export async function approveDraft(ws: string, jobId: string, kind: string) {
  if (!isKind(kind) || !isUuid(jobId)) return { error: "Unknown draft." };
  const [d] = await sql()`select body from oo_drafts where job_id = ${jobId} and kind = ${kind} and workspace_id = ${ws}`;
  if (!d) return { error: "Make a draft first." };
  const w = await claimsFor(ws, d.body as string);
  if (w.length) return { error: `Fix the flagged lines first: ${w[0]}` };
  const left = placeholders(d.body as string);
  if (left.length) return { error: `Fill in ${left[0]} first.` };
  await sql()`update oo_drafts set approved_at = now() where job_id = ${jobId} and kind = ${kind} and workspace_id = ${ws}`;
  return { ok: true as const };
}

// ---------- Replies ----------

export type Reply = { id: string; body: string; kind: string; evidence: string; received_at: Date };

export async function listReplies(ws: string, jobId: string) {
  if (!isUuid(jobId)) return [];
  const rows = await sql()`select id, body, kind, evidence, received_at from oo_replies where job_id = ${jobId} and workspace_id = ${ws} order by received_at desc`;
  return rows as unknown as Reply[];
}

export async function addReply(ws: string, jobId: string, body: string) {
  const text = clean(body, 10000);
  if (text.length < 5) return { error: "Paste the reply first." };
  const job = await getJob(ws, jobId);
  if (!job) return { error: "Job not found." };
  const c = classifyReply(text, job.company);
  await sql()`insert into oo_replies (workspace_id, job_id, body, kind, evidence) values (${ws}, ${job.id}, ${text}, ${c.kind}, ${c.evidence})`;
  return { ok: true as const, kind: c.kind };
}

export async function deleteReply(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from oo_replies where id = ${id} and workspace_id = ${ws}`;
}

export async function savePrepNotes(ws: string, jobId: string, notes: string) {
  if (!isUuid(jobId)) return;
  await sql()`update oo_jobs set prep_notes = ${clean(notes, 20000)} where id = ${jobId} and workspace_id = ${ws}`;
}

// ---------- Offers ----------

export async function getOffer(ws: string, jobId: string) {
  if (!isUuid(jobId)) return null;
  const [o] = await sql()`select o.*, o.amount::float8 as amount, to_char(o.deadline, 'YYYY-MM-DD') as deadline, j.title, j.company
    from oo_offers o join oo_jobs j on j.id = o.job_id where o.job_id = ${jobId} and o.workspace_id = ${ws}`;
  return (o ?? null) as (Offer & { notes: string }) | null;
}

export async function listOffers(ws: string) {
  const rows = await sql()`select o.*, o.amount::float8 as amount, to_char(o.deadline, 'YYYY-MM-DD') as deadline, j.title, j.company, j.status
    from oo_offers o join oo_jobs j on j.id = o.job_id where o.workspace_id = ${ws} order by o.updated_at desc`;
  return rows as unknown as (Offer & { notes: string; status: string })[];
}

export async function saveOffer(ws: string, jobId: string, v: Record<string, string>) {
  if (!isUuid(jobId)) return { error: "Job not found." };
  const [j] = await sql()`select 1 from oo_jobs where id = ${jobId} and workspace_id = ${ws}`;
  if (!j) return { error: "Job not found." };
  const amount = v.amount?.trim() ? Number(v.amount.replace(/[, ]/g, "")) : null;
  if (amount !== null && !(amount > 0 && amount < 1e12)) return { error: "Pay must be a positive number." };
  const currency = (v.currency ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency) || !Intl.supportedValuesOf("currency").includes(currency)) return { error: "Use a 3-letter currency code, like USD, EUR or INR." };
  const period = ["year", "month", "hour"].includes(v.period ?? "") ? v.period : "year";
  const contract = ["employee", "contractor", "unknown"].includes(v.contract ?? "") ? v.contract : "unknown";
  const leave = v.leave_days?.trim() ? Number(v.leave_days) : null;
  if (leave !== null && !(Number.isInteger(leave) && leave >= 0 && leave <= 365)) return { error: "Paid leave must be a whole number of days." };
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(v.deadline ?? "") ? v.deadline : null;
  await sql()`insert into oo_offers (job_id, workspace_id, amount, currency, period, contract, hours, leave_days, benefits, deadline, notes, updated_at)
    values (${jobId}, ${ws}, ${amount}, ${currency}, ${period}, ${contract}, ${clean(v.hours ?? "", 200)}, ${leave}, ${clean(v.benefits ?? "", 1000)}, ${deadline}, ${clean(v.notes ?? "", 2000)}, now())
    on conflict (job_id) do update set amount = excluded.amount, currency = excluded.currency, period = excluded.period, contract = excluded.contract,
      hours = excluded.hours, leave_days = excluded.leave_days, benefits = excluded.benefits, deadline = excluded.deadline, notes = excluded.notes, updated_at = now()`;
  return { ok: true as const };
}

// ---------- G15b: interview rounds and timed practice ----------
export const ROUND_KINDS = { screen: "Screening call", technical: "Technical", take_home: "Take-home task", onsite: "On-site / panel", final: "Final", other: "Other" } as const;
export const OUTCOMES = { pending: "Pending", passed: "Passed", not_passed: "Not passed", cancelled: "Cancelled" } as const;
export type Round = { id: string; name: string; kind: keyof typeof ROUND_KINDS; scheduled_on: string | null; outcome: keyof typeof OUTCOMES; notes: string };

export async function listRounds(ws: string, jobId: string): Promise<Round[]> {
  if (!isUuid(jobId)) return [];
  return (await sql()`select id, name, kind, to_char(scheduled_on, 'YYYY-MM-DD') as scheduled_on, outcome, notes from oo_rounds
    where job_id = ${jobId} and workspace_id = ${ws} order by scheduled_on nulls last, created_at`) as unknown as Round[];
}
export async function addRound(ws: string, jobId: string, v: { name: string; kind: string; date: string; notes: string }) {
  if (!isUuid(jobId)) return { error: "Job not found." };
  const [j] = await sql()`select 1 from oo_jobs where id = ${jobId} and workspace_id = ${ws}`;
  if (!j) return { error: "Job not found." };
  const name = clean(v.name, 80);
  if (!name) return { error: "Name the round, e.g. “Technical with the team lead”." };
  const kind = Object.hasOwn(ROUND_KINDS, v.kind) ? v.kind : "other";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(v.date) ? v.date : null;
  const [{ n }] = await sql()`select count(*)::int as n from oo_rounds where job_id = ${jobId}`;
  if ((n as number) >= 12) return { error: "Up to 12 rounds per job." };
  await sql()`insert into oo_rounds (workspace_id, job_id, name, kind, scheduled_on, notes) values (${ws}, ${jobId}, ${name}, ${kind}, ${date}, ${clean(v.notes, 1000)})`;
  return { ok: true as const };
}
export async function setRoundOutcome(ws: string, id: string, outcome: string) {
  if (!isUuid(id) || !Object.hasOwn(OUTCOMES, outcome)) return;
  await sql()`update oo_rounds set outcome = ${outcome} where id = ${id} and workspace_id = ${ws}`;
}
export async function deleteRound(ws: string, id: string) {
  if (isUuid(id)) await sql()`delete from oo_rounds where id = ${id} and workspace_id = ${ws}`;
}

export async function savePractice(ws: string, jobId: string, v: { question: string; seconds: number; limit: number; notes: string }) {
  if (!isUuid(jobId)) return { error: "Job not found." };
  const [j] = await sql()`select 1 from oo_jobs where id = ${jobId} and workspace_id = ${ws}`;
  if (!j) return { error: "Job not found." };
  const q = clean(v.question, 300);
  if (!q || !Number.isInteger(v.seconds) || v.seconds < 0 || v.seconds > 3600 || !Number.isInteger(v.limit) || v.limit < 30 || v.limit > 1800) return { error: "That practice could not be saved." };
  await sql()`insert into oo_practice (workspace_id, job_id, question, seconds, limit_seconds, notes) values (${ws}, ${jobId}, ${q}, ${v.seconds}, ${v.limit}, ${clean(v.notes, 2000)})`;
  return { ok: true as const };
}
export async function listPractice(ws: string, jobId: string) {
  if (!isUuid(jobId)) return [];
  return (await sql()`select question, seconds, limit_seconds, notes, created_at from oo_practice where job_id = ${jobId} and workspace_id = ${ws}
    order by created_at desc limit 20`) as unknown as { question: string; seconds: number; limit_seconds: number; notes: string; created_at: Date }[];
}
