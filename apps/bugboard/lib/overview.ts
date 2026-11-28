import "server-only";
import { sql } from "@p10/core/db.ts";

/** U5 dashboard data (UI/UX plan part 6, BugBoard): release tracking, reproduction status, resolution progress. */
export async function overview(ws: string) {
  const releases = await sql()`select r.version, p.key,
      (select count(*)::int from bb_bugs b where b.fixed_in = r.id) as fixed,
      (select count(*)::int from bb_bugs b where b.found_in = r.id and b.regression) as regressions
    from bb_releases r join bb_projects p on p.id = r.project_id
    where r.workspace_id = ${ws} and (r.released_on is null or r.released_on > current_date) order by p.key, r.version limit 3`;
  const [repro] = await sql()`select
      count(*) filter (where trim(steps) = '')::int as "noSteps",
      count(*) filter (where console_log <> '' or network_log <> '')::int as "withLogs",
      count(*)::int as open
    from bb_bugs where workspace_id = ${ws} and status in ('new','in_progress')`;
  const [flow] = await sql()`select
      (select count(*)::int from bb_bugs where workspace_id = ${ws} and created_at > now() - interval '14 days') as reported,
      (select count(*)::int from bb_bugs where workspace_id = ${ws} and status in ('fixed','closed') and resolution is distinct from 'wont_fix'
        and updated_at > now() - interval '14 days') as resolved`;
  return {
    releases: releases as unknown as { version: string; key: string; fixed: number; regressions: number }[],
    repro: repro as unknown as { noSteps: number; withLogs: number; open: number },
    flow: flow as unknown as { reported: number; resolved: number },
  };
}
