/**
 * Rules for anonymous usage events (G2). Pure, so they are unit tested.
 * An event is only: app, a fixed event name, the *shape* of the screen and the time.
 * Never a user, a workspace, a record id or any text someone typed.
 */

/** Event names the apps may record. Anything else is ignored. */
export const EVENT_NAMES = [
  "page_view", // a screen was opened
  "command_open", // Ctrl+K command centre opened
  "command_used", // an item was chosen in the command centre
  "command_search", // a record search ran (the words are not stored)
  "shortcuts_open", // the keyboard shortcuts list was opened
  "help_open",
  "feedback_sent",
  "ai_rated_up",
  "ai_rated_down",
  "onboarding_skipped",
  "onboarding_done",
  "filter_saved",
  "bulk_action",
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

export function isEventName(x: unknown): x is EventName {
  return typeof x === "string" && (EVENT_NAMES as readonly string[]).includes(x);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Is this path segment a record identifier (uuid, number, WEB-12 style ref, token)? */
function isId(seg: string) {
  return UUID.test(seg) || /^\d+$/.test(seg) || /^[A-Za-z]{1,10}-\d+$/.test(seg) || (/\d/.test(seg) && seg.length >= 8) || seg.length > 40;
}

/**
 * The shape of an in-app screen: "/app/doc/3f2a…?tab=text" → "/app/doc/:id".
 * Only paths inside /app are kept (public pages and share links can carry secrets in the URL); others give "".
 */
export function pathShape(path: unknown): string {
  if (typeof path !== "string") return "";
  const clean = path.split(/[?#]/)[0]!;
  if (clean !== "/app" && !clean.startsWith("/app/")) return "";
  const segs = clean.split("/").filter(Boolean).slice(0, 6).map((s) => (isId(s) ? ":id" : s.replace(/[^a-z0-9_-]/gi, "").slice(0, 30)));
  return `/${segs.join("/")}`;
}

/** Feature flags every app understands. Unknown keys are refused by the flags script. */
export const FLAGS = {
  ai: { fallback: true, note: "Claude features. Off = every AI feature uses its free built-in method (operator kill switch)." },
  command_centre: { fallback: true, note: "Ctrl+K command centre and keyboard shortcuts." },
} as const;
export type FlagKey = keyof typeof FLAGS;

export function isFlagKey(x: unknown): x is FlagKey {
  return typeof x === "string" && Object.hasOwn(FLAGS, x);
}
