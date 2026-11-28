import type { Priority } from "./schema.ts";

/** Reply-time rules (pure, unit tested). Moved out of tickets.ts (server-only) in G6. */
type SlaTicket = { priority: Priority; created_at: Date | string; first_response_at: Date | string | null; status: string };

/** First-response targets (hours) by priority. */
export const SLA_HOURS: Record<Priority, number> = { urgent: 1, high: 4, normal: 24, low: 48 };

/** Time left to the first reply. `hours` = the workspace's targets (Settings); the defaults above when not given. */
export function slaState(t: SlaTicket, now = Date.now(), hours: Record<Priority, number> = SLA_HOURS) {
  if (t.first_response_at || t.status === "solved" || t.status === "closed") return null;
  const dueAt = new Date(t.created_at).getTime() + (hours[t.priority] ?? SLA_HOURS[t.priority]) * 3600_000;
  const left = dueAt - now;
  return { overdue: left < 0, minutes: Math.round(Math.abs(left) / 60_000) };
}
