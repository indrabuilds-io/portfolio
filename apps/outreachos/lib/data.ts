import "server-only";
import { sql } from "@p10/core/db.ts";
import { csvToJobs, detectRemote, detectSalary, detectSeniority, detectSkills, fingerprint, minYears, parseCsv, safeUrl, type Remote } from "./job-parse.ts";
import { LEVELS, type Level } from "./schema.ts";
import { detectPosted } from "./g15-rules.ts";

/** Profile, skills, projects and jobs. Every query is scoped to the signed-in workspace. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
const clean = (s: string, max: number) => String(s ?? "").replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim().slice(0, max);

// ---------- Profile ----------

export type Profile = {
  name: string; headline: string; location: string; timezone: string; years_experience: string | null;
  github_url: string; portfolio_url: string; summary: string;
};

export async function getProfile(ws: string): Promise<Profile> {
  const [p] = await sql()`select name, headline, location, timezone, years_experience::text, github_url, portfolio_url, summary
    from oo_profile where workspace_id = ${ws}`;
  return (p as unknown as Profile) ?? { name: "", headline: "", location: "", timezone: "", years_experience: null, github_url: "", portfolio_url: "", summary: "" };
}

export async function saveProfile(ws: string, input: Record<string, string>) {
  const years = input.years_experience?.trim() ? Number(input.years_experience) : null;
  if (years !== null && !(years >= 0 && years <= 60)) return { error: "Years of experience must be a number from 0 to 60." };
  for (const k of ["github_url", "portfolio_url"]) if (input[k]?.trim() && !safeUrl(input[k]!)) return { error: "Links must start with https://" };
  const v = {
    name: clean(input.name ?? "", 80), headline: clean(input.headline ?? "", 160), location: clean(input.location ?? "", 80),
    timezone: clean(input.timezone ?? "", 120), github: safeUrl(input.github_url ?? ""), portfolio: safeUrl(input.portfolio_url ?? ""),
    summary: clean(input.summary ?? "", 2000),
  };
  if (!v.name) return { error: "Please add your name." };
  await sql()`insert into oo_profile (workspace_id, name, headline, location, timezone, years_experience, github_url, portfolio_url, summary, updated_at)
    values (${ws}, ${v.name}, ${v.headline}, ${v.location}, ${v.timezone}, ${years}, ${v.github}, ${v.portfolio}, ${v.summary}, now())
    on conflict (workspace_id) do update set name = excluded.name, headline = excluded.headline, location = excluded.location,
      timezone = excluded.timezone, years_experience = excluded.years_experience, github_url = excluded.github_url,
      portfolio_url = excluded.portfolio_url, summary = excluded.summary, updated_at = now()`;
  return { ok: true as const };
}

// ---------- Skills ----------

export type Skill = { id: string; name: string; level: Level; evidence: string };

export async function listSkills(ws: string) {
  const rows = await sql()`select id, name, level, evidence from oo_skills where workspace_id = ${ws}
    order by case level when 'strong' then 0 when 'working' then 1 else 2 end, name`;
  return rows as unknown as Skill[];
}

export async function addSkill(ws: string, input: { name: string; level: string; evidence: string }) {
  const name = clean(input.name, 60);
  if (!name) return { error: "Name the skill." };
  const level = LEVELS.includes(input.level as Level) ? input.level : "working";
  const [r] = await sql()`insert into oo_skills (workspace_id, name, level, evidence)
    values (${ws}, ${name}, ${level}, ${clean(input.evidence, 500)}) on conflict do nothing returning id`;
  return r ? { ok: true as const } : { error: `“${name}” is already in your skills.` };
}

export async function updateSkill(ws: string, id: string, input: { level: string; evidence: string }) {
  if (!isUuid(id)) return;
  const level = LEVELS.includes(input.level as Level) ? input.level : "working";
  await sql()`update oo_skills set level = ${level}, evidence = ${clean(input.evidence, 500)} where id = ${id} and workspace_id = ${ws}`;
}

export async function deleteSkill(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from oo_skills where id = ${id} and workspace_id = ${ws}`;
}

// ---------- Projects (portfolio evidence) ----------

export type Project = { id: string; name: string; description: string; live_url: string; github_url: string; tech: string[] };

export async function listProjects(ws: string) {
  const rows = await sql()`select id, name, description, live_url, github_url, tech from oo_projects
    where workspace_id = ${ws} order by position, created_at`;
  return rows as unknown as Project[];
}

export async function saveProject(ws: string, input: { id?: string; name: string; description: string; live_url: string; github_url: string; tech: string }) {
  const name = clean(input.name, 80);
  if (!name) return { error: "Name the project." };
  for (const u of [input.live_url, input.github_url]) if (u?.trim() && !safeUrl(u)) return { error: "Links must start with https://" };
  const tech = [...new Set(String(input.tech ?? "").split(",").map((t) => clean(t, 40)).filter(Boolean))].slice(0, 15);
  const v = { description: clean(input.description, 600), live: safeUrl(input.live_url ?? ""), gh: safeUrl(input.github_url ?? "") };
  if (input.id) {
    if (!isUuid(input.id)) return { error: "Project not found." };
    const [r] = await sql()`update oo_projects set name = ${name}, description = ${v.description}, live_url = ${v.live}, github_url = ${v.gh}, tech = ${tech}
      where id = ${input.id} and workspace_id = ${ws} returning id`;
    return r ? { ok: true as const } : { error: "Project not found." };
  }
  await sql()`insert into oo_projects (workspace_id, name, description, live_url, github_url, tech, position)
    values (${ws}, ${name}, ${v.description}, ${v.live}, ${v.gh}, ${tech}, (select coalesce(max(position), -1) + 1 from oo_projects where workspace_id = ${ws}))`;
  return { ok: true as const };
}

export async function deleteProject(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from oo_projects where id = ${id} and workspace_id = ${ws}`;
}

// ---------- Jobs ----------

export type Job = {
  id: string; title: string; company: string; location: string; remote: Remote; salary: string; seniority: string;
  min_years: number | null; skills: string[]; description: string; source_url: string; source: string; status: string;
  created_at: Date; updated_at: Date; posted_on: string | null; company_id: string | null;
  eligibility_confirmed: "yes" | "no" | null; eligibility_note: string; eligibility_confirmed_at: Date | null;
};

export async function listJobs(ws: string, opts: { q?: string; remote?: string } = {}) {
  const q = (opts.q ?? "").trim().slice(0, 100);
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const remote = ["remote", "hybrid", "onsite", "unknown"].includes(opts.remote ?? "") ? opts.remote! : "";
  const rows = await sql()`select id, title, company, location, remote, salary, seniority, min_years, skills, source_url, source, status, created_at, updated_at,
      description, eligibility_confirmed, eligibility_note, eligibility_confirmed_at, to_char(posted_on, 'YYYY-MM-DD') as posted_on, company_id
    from oo_jobs where workspace_id = ${ws}
      and (${q} = '' or title ilike ${like} or company ilike ${like} or location ilike ${like} or array_to_string(skills, ' ') ilike ${like})
      and (${remote} = '' or remote = ${remote})
    order by created_at desc limit 500`;
  return rows as unknown as Job[];
}

export async function getJob(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [j] = await sql()`select * from oo_jobs where id = ${id} and workspace_id = ${ws}`;
  if (j && j.posted_on instanceof Date) j.posted_on = j.posted_on.toISOString().slice(0, 10); // same shape as listJobs
  return (j ?? null) as Job | null;
}

type NewJob = { title: string; company: string; location: string; salary: string; description: string; source_url: string };

/** Saves one job. The same company + title again is refused with a link to the saved one. */
export async function addJob(ws: string, input: NewJob, source: "paste" | "manual" = "paste") {
  const title = clean(input.title, 160);
  const company = clean(input.company, 120);
  if (!title || !company) return { error: "A job needs a title and a company." };
  if (input.source_url?.trim() && !safeUrl(input.source_url)) return { error: "The link must start with https://" };
  const description = clean(input.description, 30000);
  const location = clean(input.location, 160);
  const all = `${title}\n${location}\n${description}`;
  const fp = fingerprint(company, title);
  const [dupe] = await sql()`select id from oo_jobs where workspace_id = ${ws} and fingerprint = ${fp}`;
  if (dupe) return { error: "You already saved this job.", duplicateId: dupe.id as string };
  const [r] = await sql()`insert into oo_jobs (workspace_id, title, company, location, remote, salary, seniority, min_years, skills, description, source_url, source, fingerprint, posted_on)
    values (${ws}, ${title}, ${company}, ${location}, ${detectRemote(all)}, ${clean(input.salary, 80) || detectSalary(description)},
      ${detectSeniority(title, description)}, ${minYears(description)}, ${detectSkills(all)}, ${description}, ${safeUrl(input.source_url ?? "")}, ${source}, ${fp},
      ${detectPosted(input.description, new Date().toISOString().slice(0, 10))})
    on conflict (workspace_id, fingerprint) do nothing returning id`;
  return r ? { ok: true as const, id: r.id as string } : { error: "You already saved this job." };
}

/** Imports a CSV of jobs. Duplicates (already saved, or twice in the file) are skipped and counted. */
export async function importCsv(ws: string, text: string) {
  if (text.length > 3_000_000) return { error: "The file is too large (3 MB at most)." };
  const parsed = csvToJobs(parseCsv(text));
  if (parsed.error) return { error: parsed.error };
  let added = 0, duplicates = 0;
  await sql().begin(async (tx) => {
    for (const j of parsed.jobs) {
      const [r] = await tx`insert into oo_jobs (workspace_id, title, company, location, remote, salary, seniority, min_years, skills, description, source_url, source, fingerprint, posted_on)
        values (${ws}, ${j.title}, ${j.company}, ${j.location}, ${j.remote}, ${j.salary}, ${j.seniority}, ${j.min_years}, ${j.skills},
          ${j.description}, ${j.url}, 'csv', ${fingerprint(j.company, j.title)}, ${detectPosted(j.description, new Date().toISOString().slice(0, 10))})
        on conflict (workspace_id, fingerprint) do nothing returning id`;
      if (r) added++; else duplicates++;
    }
  });
  return { ok: true as const, added, duplicates, skipped: parsed.skipped };
}

export async function deleteJob(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from oo_jobs where id = ${id} and workspace_id = ${ws}`;
}

/** The person's own check with the employer ("yes, they hire in India" / "no"), or clear it. */
export async function confirmEligibility(ws: string, id: string, answer: string, note: string) {
  if (!isUuid(id)) return { error: "Job not found." };
  const v = answer === "yes" || answer === "no" ? answer : null;
  const [r] = await sql()`update oo_jobs set eligibility_confirmed = ${v}, eligibility_note = ${v ? clean(note, 500) : ""},
      eligibility_confirmed_at = ${v ? new Date() : null}, updated_at = now()
    where id = ${id} and workspace_id = ${ws} returning id`;
  return r ? { ok: true as const } : { error: "Job not found." };
}

/** Everything a job is compared with: years of experience, skills and projects. */
export async function matchContext(ws: string) {
  const [p, skills, projects] = await Promise.all([getProfile(ws), listSkills(ws), listProjects(ws)]);
  const years = p.years_experience === null || p.years_experience === undefined ? null : Number(p.years_experience);
  return { years: Number.isFinite(years) ? years : null, skills, projects };
}

/** The posting date when the post did not say it (or said it wrongly). Empty clears it. Not in the future. */
export async function setPostedOn(ws: string, id: string, date: string) {
  if (!isUuid(id)) return { error: "Job not found." };
  const d = date.trim();
  if (d && (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > new Date().toISOString().slice(0, 10))) return { error: "Choose a date that is not in the future." };
  await sql()`update oo_jobs set posted_on = ${d || null}, updated_at = now() where id = ${id} and workspace_id = ${ws}`;
  return { ok: true as const };
}
