/**
 * Mentions, repeating tasks and project templates. Pure functions and data, unit tested.
 */

export const REPEATS = { none: "Does not repeat", daily: "Every day", weekdays: "Every weekday", weekly: "Every week", monthly: "Every month" } as const;
export type Repeat = keyof typeof REPEATS;
export const isRepeat = (v: unknown): v is Repeat => typeof v === "string" && v in REPEATS;

const DAY = 86400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Due date of the next copy of a repeating task. Counts from the old due date (or today if it had none);
 * if that is already in the past, keeps stepping until the date is after today, so a late task does not
 * create a copy that is late from the start. Monthly keeps the day of month, clamped (31 Jan → 28/29 Feb).
 */
export function nextDue(due: string | null, rule: Repeat, today: string): string | null {
  if (rule === "none") return null;
  let d = due ?? today;
  const step = (from: string) => {
    const t = Date.parse(from);
    if (rule === "daily") return iso(t + DAY);
    if (rule === "weekly") return iso(t + 7 * DAY);
    if (rule === "weekdays") {
      let n = t + DAY;
      while ([0, 6].includes(new Date(n).getUTCDay())) n += DAY;
      return iso(n);
    }
    const [y, m, day] = from.split("-").map(Number) as [number, number, number];
    const baseDay = Number((due ?? today).slice(8, 10)) || day;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); // last day of next month
    return iso(Date.UTC(y, m, Math.min(baseDay, last)));
  };
  d = step(d);
  for (let i = 0; d <= today && i < 400; i++) d = step(d);
  return d;
}

/** People named with @ in a comment: "@Mei", "@mei chen" or "@Mei Chen" (first name, or full name). */
export function findMentions(body: string, people: { id: string; name: string }[]) {
  const text = body.toLowerCase();
  const found = new Set<string>();
  // Longer names first, so "@Mei Chen" is matched as Mei Chen even if there is also a "Mei".
  const byLength = [...people].sort((a, b) => b.name.length - a.name.length);
  for (const p of byLength) {
    const full = p.name.toLowerCase();
    const first = full.split(/\s+/)[0]!;
    for (const n of [full, first]) {
      const re = new RegExp(`(^|[^\\w@])@${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`, "i");
      if (re.test(text)) { found.add(p.id); break; }
    }
  }
  return [...found];
}

/** Splits a comment into text and @mention parts, for highlighting. */
export function mentionParts(body: string, people: { name: string }[]) {
  const names = people.flatMap((p) => [p.name, p.name.split(/\s+/)[0]!]).sort((a, b) => b.length - a.length);
  if (!names.length) return [{ text: body, mention: false }];
  const re = new RegExp(`@(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\w])`, "gi");
  const out: { text: string; mention: boolean }[] = [];
  let last = 0;
  for (const m of body.matchAll(re)) {
    if (m.index! > last) out.push({ text: body.slice(last, m.index), mention: false });
    out.push({ text: m[0], mention: true });
    last = m.index! + m[0].length;
  }
  if (last < body.length) out.push({ text: body.slice(last), mention: false });
  return out;
}

// ---------- Templates ----------

/** [title, column index, due in days (null = none), priority, labels, checklist] */
export type TemplateTask = [string, number, number | null, "low" | "medium" | "high", string[], string[]];
export type Template = { name: string; description: string; color: string; columns: [string, boolean][]; tasks: TemplateTask[] };

const STD: [string, boolean][] = [["To do", false], ["In progress", false], ["Review", false], ["Done", true]];

export const BUILT_IN_TEMPLATES: Record<string, Template> = {
  "website-launch": {
    name: "Website launch", description: "Copy, design, build and go live.", color: "#7c5cff", columns: STD,
    tasks: [
      ["Write page copy", 0, 5, "high", ["content"], ["Homepage", "Pricing", "About"]],
      ["Design key pages", 0, 8, "high", ["design"], []],
      ["Build pages", 0, 14, "high", ["dev"], []],
      ["SEO titles and descriptions", 0, 16, "medium", ["content"], []],
      ["Test on phones and browsers", 0, 18, "medium", ["dev"], ["iPhone Safari", "Android Chrome", "Desktop"]],
      ["Go live", 0, 20, "high", ["dev"], ["Domain", "SSL", "Analytics"]],
    ],
  },
  "product-sprint": {
    name: "Two-week sprint", description: "Plan, build, review and ship in two weeks.", color: "#3b82f6",
    columns: [["Backlog", false], ["In progress", false], ["Code review", false], ["Shipped", true]],
    tasks: [
      ["Sprint planning", 0, 0, "high", ["meeting"], []],
      ["Daily stand-up notes", 0, 1, "low", ["meeting"], []],
      ["Fix top 3 bugs", 0, 7, "high", ["bug"], []],
      ["Build the main feature", 0, 10, "high", ["dev"], []],
      ["Sprint demo", 0, 13, "medium", ["meeting"], []],
      ["Retrospective", 0, 14, "medium", ["meeting"], ["What went well", "What to change"]],
    ],
  },
  "event-plan": {
    name: "Event plan", description: "Venue, invites, run of show and follow-up.", color: "#f59e0b", columns: STD,
    tasks: [
      ["Book the venue", 0, 3, "high", ["venue"], []],
      ["Send invitations", 0, 7, "high", ["invites"], []],
      ["Order food and drinks", 0, 12, "medium", ["catering"], []],
      ["Run of show", 0, 14, "medium", ["plan"], ["Welcome", "Talks", "Networking"]],
      ["Thank-you email", 0, 18, "low", ["follow-up"], []],
    ],
  },
};

/** Turns a live project into a template: due dates become "days from the day the project is created". */
export function toTemplate(
  p: { name: string; description: string; color: string },
  columns: { id: string; name: string; is_done: boolean }[],
  tasks: { title: string; column_id: string; due_date: string | null; priority: "low" | "medium" | "high"; labels: string[]; checks: string[] }[],
  today: string,
): Template {
  const colIndex = new Map(columns.map((c, i) => [c.id, i]));
  const firstOpen = Math.max(0, columns.findIndex((c) => !c.is_done));
  return {
    name: p.name, description: p.description, color: p.color,
    columns: columns.map((c) => [c.name, c.is_done]),
    // Every task starts again in the first open column; finished work starts unfinished.
    tasks: tasks.slice(0, 200).map((t) => [
      t.title, colIndex.has(t.column_id) ? firstOpen : 0,
      t.due_date ? Math.max(0, Math.round((Date.parse(t.due_date) - Date.parse(today)) / DAY)) : null,
      t.priority, t.labels, t.checks,
    ]),
  };
}
