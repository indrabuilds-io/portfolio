import "server-only";
import { sql } from "@p10/core/db.ts";
import { safeUrl } from "./job-parse.ts";
import { overLimit, responseRates } from "./g15-rules.ts";

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const clean = (s: string, n: number) => s.replace(/\s+/g, " ").trim().slice(0, n);

// ---------- Companies ----------
/** One company record per company name; jobs saved before (or by the demo) are linked on the next visit. */
export async function syncCompanies(ws: string) {
  await sql()`insert into oo_companies (workspace_id, name)
    select distinct on (lower(company)) workspace_id, company from oo_jobs j
    where j.workspace_id = ${ws} and j.company_id is null and j.company <> ''
      and not exists (select 1 from oo_companies c where c.workspace_id = j.workspace_id and lower(c.name) = lower(j.company))
    on conflict do nothing`;
  await sql()`update oo_jobs j set company_id = c.id from oo_companies c
    where j.workspace_id = ${ws} and j.company_id is null and c.workspace_id = j.workspace_id and lower(c.name) = lower(j.company)`;
}

export type Company = { id: string; name: string; website: string; background: string; hiring: "hiring" | "paused" | "unknown"; verified: boolean; verify_note: string; jobs: number };
export async function listCompanies(ws: string): Promise<Company[]> {
  await syncCompanies(ws);
  return (await sql()`select c.id, c.name, c.website, c.background, c.hiring, c.verified, c.verify_note, count(j.id)::int as jobs
    from oo_companies c left join oo_jobs j on j.company_id = c.id where c.workspace_id = ${ws} group by c.id order by lower(c.name)`) as unknown as Company[];
}
export async function getCompany(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [c] = await sql()`select id, name, website, background, hiring, verified, verify_note from oo_companies where id = ${id} and workspace_id = ${ws}`;
  if (!c) return null;
  const jobs = await sql()`select id, title, status, to_char(created_at, 'YYYY-MM-DD') as saved from oo_jobs where company_id = ${id} order by created_at desc`;
  return { ...(c as unknown as Omit<Company, "jobs">), jobs: jobs as unknown as { id: string; title: string; status: string; saved: string }[] };
}
/** Verified = you checked the company is real (website, registry, people). A note says how; "verified" needs one. */
export async function saveCompany(ws: string, id: string, input: { website: string; background: string; hiring: string; verified: boolean; verify_note: string }) {
  if (!isUuid(id)) return { error: "Company not found." };
  if (input.website.trim() && !safeUrl(input.website)) return { error: "The website must start with https://" };
  const hiring = ["hiring", "paused", "unknown"].includes(input.hiring) ? input.hiring : "unknown";
  const note = clean(input.verify_note, 300);
  if (input.verified && !note) return { error: "Say how you checked it (for example: company registry, LinkedIn page, a call with the recruiter)." };
  const [r] = await sql()`update oo_companies set website = ${safeUrl(input.website) ?? ""}, background = ${clean(input.background, 2000)}, hiring = ${hiring},
    verified = ${input.verified}, verify_note = ${note} where id = ${id} and workspace_id = ${ws} returning id`;
  return r ? { ok: true as const } : { error: "Company not found." };
}

// ---------- Daily application limit ----------
export async function dailyLimit(ws: string) {
  const [p] = await sql()`select daily_limit from oo_profile where workspace_id = ${ws}`;
  return (p?.daily_limit as number | undefined) ?? 10;
}
export async function appliedToday(ws: string) {
  const [r] = await sql()`select count(*)::int as n from oo_stage_history where workspace_id = ${ws} and to_stage = 'applied'
    and at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'`;
  return (r?.n as number) ?? 0;
}
/** null = fine; otherwise the reason this move to "applied" is refused today. */
export async function applyLimitError(ws: string) {
  return overLimit(await appliedToday(ws), await dailyLimit(ws));
}
export async function setDailyLimit(ws: string, n: number) {
  if (!Number.isInteger(n) || n < 1 || n > 50) return { error: "Choose a daily limit from 1 to 50." };
  await sql()`insert into oo_profile (workspace_id, daily_limit) values (${ws}, ${n}) on conflict (workspace_id) do update set daily_limit = excluded.daily_limit`;
  return { ok: true as const };
}

// ---------- Response rates ----------
/** Applications = jobs that reached "applied" (or later). Answered = a reply was recorded, or it reached interview/offer. */
export async function rates(ws: string) {
  const rows = await sql()`select coalesce(s.name, j.source) as source, j.remote,
      (exists (select 1 from oo_replies r where r.job_id = j.id) or j.status in ('interview','offer')
        or exists (select 1 from oo_stage_history h where h.job_id = j.id and h.to_stage in ('interview','offer'))) as replied
    from oo_jobs j left join oo_sources s on s.id = j.source_id
    where j.workspace_id = ${ws} and (j.status in ('applied','interview','offer','rejected','withdrawn')
      or exists (select 1 from oo_stage_history h where h.job_id = j.id and h.to_stage = 'applied'))`;
  return responseRates(rows as unknown as { source: string; remote: string; replied: boolean }[]);
}
