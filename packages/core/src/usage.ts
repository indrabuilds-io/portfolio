import "server-only";
import { sql } from "./db.ts";
import { allow, clientIp } from "./limit.ts";
import { log } from "./log.ts";
import { FLAGS, isEventName, pathShape, type FlagKey } from "./usage-rules.ts";

/**
 * Anonymous usage events (self-hosted, no personal data) and feature flags.
 * Read them with `node scripts/usage.mjs <app>`; switch flags with `node scripts/flags.mjs <app> <key> on|off`.
 */

/** Records one event. Unknown names are ignored; failures never break the screen. 120 events per minute per network. */
export async function track(app: string, name: unknown, path?: unknown): Promise<void> {
  if (!isEventName(name)) return;
  if (!allow(`ev:${await clientIp()}`, 120, 60_000)) return;
  try {
    await sql()`insert into core_events (app, name, path) values (${app}, ${name}, ${pathShape(path)})`;
  } catch (e) {
    log("warn", app, "track_failed", { error: String(e) });
  }
}

/** Counts per event name and screen over the last `days` days. */
export async function usageReport(app: string, days = 30) {
  return sql()<{ name: string; path: string; n: number }[]>`
    select name, path, count(*)::int as n from core_events
    where app = ${app} and created_at > now() - make_interval(days => ${days})
    group by name, path order by n desc limit 200`;
}

const g = globalThis as unknown as { __p10flags?: Map<string, { at: number; on: boolean }> };

/** Is a flag on for this app? Cached for 30 seconds; falls back to the flag's default when unset or unreadable. */
export async function flagOn(app: string, key: FlagKey): Promise<boolean> {
  g.__p10flags ??= new Map();
  const id = `${app}:${key}`;
  const hit = g.__p10flags.get(id);
  if (hit && Date.now() - hit.at < 30_000) return hit.on;
  let on: boolean = FLAGS[key].fallback;
  try {
    const [row] = await sql()<{ enabled: boolean }[]>`select enabled from core_flags where app = ${app} and key = ${key}`;
    if (row) on = row.enabled;
  } catch {
    // table not migrated yet or database busy: use the default
  }
  g.__p10flags.set(id, { at: Date.now(), on });
  return on;
}
