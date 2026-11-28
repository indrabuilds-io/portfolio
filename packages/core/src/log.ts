/**
 * Structured logs: one JSON line per event, so a host's log viewer (Vercel, any log drain) can search and filter.
 * Never log passwords, tokens or message text — pass ids and counts.
 */
type Level = "info" | "warn" | "error";
const SECRET = /(pass(word)?|token|secret|hash|cookie|authorization)/i;

export function clean(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, SECRET.test(k) ? "[hidden]" : v instanceof Error ? v.message : v]));
}

export function log(level: Level, app: string, event: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, app, event, ...clean(fields) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
