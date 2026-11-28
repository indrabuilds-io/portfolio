import "server-only";
import { sql } from "@p10/core/db.ts";
import type { TransactionSql } from "postgres";
import type { Question } from "./g9-rules.ts";

type Db = ReturnType<typeof sql> | TransactionSql<Record<string, unknown>>;

/** Base G9 reads shared by booking.ts and g9.ts (kept apart so neither imports the other). */

/** Active resources a service needs, with how many of each exist. Inside a transaction pass `tx`: the dev database has one connection, so a second one would wait for ever. */
export async function serviceNeeds(serviceId: string, db: Db = sql()) {
  const rows = await db`select r.id, r.name, r.quantity from bf_service_resources sr join bf_resources r on r.id = sr.resource_id
    where sr.service_id = ${serviceId} and r.active order by r.name`;
  return rows as unknown as { id: string; name: string; quantity: number }[];
}

export async function workspaceQuestions(ws: string) {
  const rows = await sql()`select id, service_id, label, kind, options, required from bf_questions where workspace_id = ${ws} order by position, created_at`;
  return rows as unknown as Question[];
}
