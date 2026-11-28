import "server-only";
import { sql } from "@p10/core/db.ts";
import { isStep, type Step } from "./clean.ts";

/** Saved recipes: a named list of steps that can be used again on another dataset. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type Recipe = { id: string; name: string; steps: Step[]; headers: string[]; created_at: Date };

export async function listRecipes(ws: string) {
  return (await sql()`select * from dc_recipes where workspace_id = ${ws} order by created_at desc limit 50`) as unknown as Recipe[];
}

export async function getRecipe(ws: string, id: string) {
  if (!UUID.test(id)) return null;
  const [r] = await sql()`select * from dc_recipes where id = ${id} and workspace_id = ${ws}`;
  return (r ?? null) as Recipe | null;
}

export async function saveRecipe(ws: string, name: string, steps: Step[], headers: string[]) {
  const n = name.trim().slice(0, 80);
  if (!n) return { error: "Give the recipe a name." };
  if (!steps.length) return { error: "There are no steps to save yet." };
  if (steps.length > 100 || !steps.every(isStep)) return { error: "That recipe is not valid." };
  const [{ c }] = await sql()`select count(*)::int as c from dc_recipes where workspace_id = ${ws}`;
  if (c >= 50) return { error: "You can keep up to 50 recipes. Delete one first." };
  const [r] = await sql()`insert into dc_recipes (workspace_id, name, steps, headers) values (${ws}, ${n}, ${sql().json(steps)}, ${sql().json(headers)}) returning id`;
  return { id: r!.id as string };
}

export async function deleteRecipe(ws: string, id: string) {
  if (!UUID.test(id)) return;
  await sql()`delete from dc_recipes where id = ${id} and workspace_id = ${ws}`;
}
