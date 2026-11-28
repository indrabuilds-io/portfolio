import "server-only";
import { sql } from "@p10/core/db.ts";
import { isUuid } from "./bugs.ts";
import { validTemplate, type Template } from "./g13-rules.ts";

/** G13 reproduction templates: per project, or for every project (project_id null). */

export async function listTemplates(ws: string) {
  return (await sql()`select t.id, t.name, t.steps, t.expected, t.actual, t.environment, t.project_id, p.key as project_key
    from bb_templates t left join bb_projects p on p.id = t.project_id
    where t.workspace_id = ${ws} order by t.name`) as unknown as (Template & { project_id: string | null; project_key: string | null })[];
}

/** Templates offered for one project: its own and the shared ones. */
export async function templatesFor(ws: string, projectId: string) {
  return (await listTemplates(ws)).filter((t) => t.project_id === null || t.project_id === projectId);
}

export async function saveTemplate(ws: string, input: { projectId: string; name: string; steps: string; expected: string; actual: string; environment: string }) {
  const v = validTemplate(input);
  if ("error" in v) return v;
  let project: string | null = null;
  if (input.projectId) {
    if (!isUuid(input.projectId)) return { error: "Project not found." };
    const [p] = await sql()`select id from bb_projects where id = ${input.projectId} and workspace_id = ${ws}`;
    if (!p) return { error: "Project not found." };
    project = p.id as string;
  }
  const [{ c }] = await sql()`select count(*)::int as c from bb_templates where workspace_id = ${ws}`;
  if (c >= 40) return { error: "You can keep up to 40 templates. Delete one first." };
  await sql()`insert into bb_templates (workspace_id, project_id, name, steps, expected, actual, environment)
    values (${ws}, ${project}, ${v.name}, ${v.steps}, ${v.expected}, ${v.actual}, ${v.environment})`;
  return { ok: true as const };
}

export async function deleteTemplate(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from bb_templates where id = ${id} and workspace_id = ${ws}`;
}

/** Public form: only the names and steps of templates for that project (no internal notes exist on them). */
export async function publicTemplates(projectId: string) {
  return (await sql()`select t.id, t.name, t.steps, t.expected, t.actual, '' as environment from bb_templates t
    join bb_projects p on p.id = t.project_id or t.project_id is null
    where p.id = ${projectId} and t.workspace_id = p.workspace_id order by t.name limit 20`) as unknown as Template[];
}
