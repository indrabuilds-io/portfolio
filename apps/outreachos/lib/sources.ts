import "server-only";
import { sql } from "@p10/core/db.ts";
import { isUuid } from "./data.ts";
import { detectRemote, detectSalary, detectSeniority, detectSkills, fingerprint, minYears, safeUrl } from "./job-parse.ts";
import { parseFeed, splitFeedTitle } from "./safety.ts";

/** Job sources with the person's own terms check. Every query is scoped to the workspace. */
const clean = (s: string, max: number) => String(s ?? "").replace(/\u0000/g, "").trim().slice(0, max);
export const KINDS = { career_page: "Company careers page", job_board: "Job board", referral: "Referral / network", other: "Other" } as const;
type Kind = keyof typeof KINDS;

export type Source = {
  id: string; name: string; url: string; kind: Kind; terms_checked: boolean; terms_note: string; checked_at: Date | null; jobs: number;
};

export async function listSources(ws: string) {
  const rows = await sql()`select s.*, (select count(*)::int from oo_jobs j where j.source_id = s.id) as jobs
    from oo_sources s where s.workspace_id = ${ws} order by s.created_at`;
  return rows as unknown as Source[];
}

export async function addSource(ws: string, v: { name: string; url: string; kind: string; terms_checked: boolean; terms_note: string }) {
  const name = clean(v.name, 80);
  if (!name) return { error: "Name the source." };
  if (v.url.trim() && !safeUrl(v.url)) return { error: "The link must start with https://" };
  if (v.terms_checked && clean(v.terms_note, 500).length < 10) return { error: "Write what the terms allow, so you can check it again later." };
  const kind = v.kind in KINDS ? v.kind : "other";
  await sql()`insert into oo_sources (workspace_id, name, url, kind, terms_checked, terms_note, checked_at)
    values (${ws}, ${name}, ${safeUrl(v.url)}, ${kind}, ${v.terms_checked}, ${clean(v.terms_note, 500)}, ${v.terms_checked ? new Date() : null})`;
  return { ok: true as const };
}

export async function setTerms(ws: string, id: string, checked: boolean, note: string) {
  if (!isUuid(id)) return { error: "Source not found." };
  if (checked && clean(note, 500).length < 10) return { error: "Write what the terms allow, so you can check it again later." };
  const [r] = await sql()`update oo_sources set terms_checked = ${checked}, terms_note = ${checked ? clean(note, 500) : ""},
      checked_at = ${checked ? new Date() : null} where id = ${id} and workspace_id = ${ws} returning id`;
  return r ? { ok: true as const } : { error: "Source not found." };
}

export async function deleteSource(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from oo_sources where id = ${id} and workspace_id = ${ws}`;
}

/**
 * Imports a feed FILE (RSS or Atom) the person downloaded from a source whose terms they checked.
 * Refused for unchecked sources. Items without a company in the title are skipped and counted.
 */
export async function importFeed(ws: string, sourceId: string, xml: string) {
  if (!isUuid(sourceId)) return { error: "Choose a source." };
  const [src] = await sql()`select id, name, terms_checked from oo_sources where id = ${sourceId} and workspace_id = ${ws}`;
  if (!src) return { error: "Choose a source." };
  if (!src.terms_checked) return { error: `Check the terms of “${src.name}” on the Sources page before importing from it.` };
  if (xml.length > 5_000_000) return { error: "The file is too large (5 MB at most)." };
  const items = parseFeed(xml);
  if (!items.length) return { error: "No jobs found. Upload an RSS or Atom file." };
  let added = 0, duplicates = 0, noCompany = 0;
  await sql().begin(async (tx) => {
    for (const it of items) {
      const { title, company } = splitFeedTitle(it.title);
      if (!company) { noCompany++; continue; }
      const all = `${title}\n${it.description}`;
      const [r] = await tx`insert into oo_jobs (workspace_id, title, company, location, remote, salary, seniority, min_years, skills, description,
          source_url, source, fingerprint, source_id)
        values (${ws}, ${title.slice(0, 160)}, ${company.slice(0, 120)}, '', ${detectRemote(all)}, ${detectSalary(it.description).slice(0, 80)},
          ${detectSeniority(title, it.description)}, ${minYears(it.description)}, ${detectSkills(all)}, ${it.description},
          ${safeUrl(it.link)}, 'feed', ${fingerprint(company, title)}, ${src.id})
        on conflict (workspace_id, fingerprint) do nothing returning id`;
      if (r) added++; else duplicates++;
    }
  });
  return { ok: true as const, added, duplicates, noCompany };
}
