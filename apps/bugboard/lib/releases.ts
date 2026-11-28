import "server-only";
import { sql } from "@p10/core/db.ts";
import { isUuid } from "./bugs.ts";
import { compareVersions, releaseNotes, validVersion, type Release, type Severity } from "./meta.ts";

/** Releases (versions) per project. Bugs point at the release they were found in and the one that fixes them. */

export type ReleaseRow = Release & { key: string; project_name: string; color: string; fixed: number; found: number; regressions: number };

export async function listReleases(ws: string) {
  const rows = await sql()`select r.id, r.project_id, r.version, to_char(r.released_on, 'YYYY-MM-DD') as released_on,
      p.key, p.name as project_name, p.color,
      (select count(*)::int from bb_bugs b where b.fixed_in = r.id) as fixed,
      (select count(*)::int from bb_bugs b where b.found_in = r.id) as found,
      (select count(*)::int from bb_bugs b where b.found_in = r.id and b.regression) as regressions
    from bb_releases r join bb_projects p on p.id = r.project_id where r.workspace_id = ${ws}`;
  return (rows as unknown as ReleaseRow[]).sort((a, b) => a.key.localeCompare(b.key) || compareVersions(b.version, a.version));
}

export async function createRelease(ws: string, input: { projectId: string; version: string; releasedOn: string }) {
  const version = input.version.trim().slice(0, 40);
  if (!isUuid(input.projectId)) return { error: "Choose a project." };
  if (!validVersion(version)) return { error: "Use a version like 2.5.0 or v3.1." };
  if (input.releasedOn && !/^\d{4}-\d{2}-\d{2}$/.test(input.releasedOn)) return { error: "Please enter a valid date, or leave it empty." };
  const [p] = await sql()`select key from bb_projects where id = ${input.projectId} and workspace_id = ${ws}`;
  if (!p) return { error: "Choose a project." };
  const r = await sql()`insert into bb_releases (workspace_id, project_id, version, released_on)
    values (${ws}, ${input.projectId}, ${version}, ${input.releasedOn || null}) on conflict (project_id, version) do nothing returning id`;
  if (!r.length) return { error: `${p.key} ${version} already exists.` };
  return { id: r[0]!.id as string, label: `${p.key} ${version}` };
}

export async function markReleased(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`update bb_releases set released_on = current_date where id = ${id} and workspace_id = ${ws} and released_on is null`;
}

export async function releaseDetail(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [r] = await sql()`select r.id, r.project_id, r.version, to_char(r.released_on, 'YYYY-MM-DD') as released_on, p.key, p.name as project_name, p.color
    from bb_releases r join bb_projects p on p.id = r.project_id where r.id = ${id} and r.workspace_id = ${ws}`;
  if (!r) return null;
  const bugs = await sql()`select p.key || '-' || b.number as ref, b.title, b.severity, b.fixed_in, b.found_in, b.regression, b.status, b.resolution, b.priority
    from bb_bugs b join bb_projects p on p.id = b.project_id where b.workspace_id = ${ws} and (b.fixed_in = ${id} or b.found_in = ${id})`;
  return {
    release: r as unknown as ReleaseRow,
    notes: releaseNotes(bugs as unknown as { ref: string; title: string; severity: Severity; fixed_in: string | null; found_in: string | null; regression: boolean; status: string; resolution: string | null }[], id),
  };
}
