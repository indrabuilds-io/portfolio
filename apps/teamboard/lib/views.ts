/**
 * Date maths for the List, Calendar and Timeline views. All dates are YYYY-MM-DD in UTC, so server and browser agree.
 * Pure functions, unit tested.
 */

const DAY = 86400_000;
export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** "2026-11" from a query value, or the month of `today` when missing or malformed. */
export function parseMonth(v: string | undefined, today: string) {
  return v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : today.slice(0, 7);
}

export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/** Weeks (Monday first) covering the month; each cell knows if it is inside the month. */
export function monthGrid(month: string) {
  const first = `${month}-01`;
  const weekday = (new Date(first).getUTCDay() + 6) % 7; // Monday = 0
  const start = addDays(first, -weekday);
  const next = `${shiftMonth(month, 1)}-01`;
  const weeks: { date: string; inMonth: boolean }[][] = [];
  for (let d = start; d < next || weeks.at(-1)?.length !== 7; d = addDays(d, 1)) {
    if (!weeks.length || weeks.at(-1)!.length === 7) weeks.push([]);
    weeks.at(-1)!.push({ date: d, inMonth: d.startsWith(month) });
  }
  return weeks;
}

export const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01`));

export type Span = { start: string; end: string };

/**
 * Timeline window: from the earliest start to the latest end, padded by 2 days, at least `minDays` wide,
 * and always containing today.
 */
export function timelineWindow(spans: Span[], today: string, minDays = 28) {
  let from = today;
  let to = today;
  for (const s of spans) {
    if (s.start < from) from = s.start;
    if (s.end > to) to = s.end;
  }
  from = addDays(from, -2);
  to = addDays(to, 2);
  const width = daysBetween(from, to) + 1;
  if (width < minDays) to = addDays(from, minDays - 1);
  return { from, to, days: daysBetween(from, to) + 1 };
}

/** Left offset and width of a bar, as % of the window. A bar lasts at least one day; an end before the start is clamped. */
export function barPosition(span: Span, win: { from: string; days: number }) {
  const start = Math.max(0, daysBetween(win.from, span.start));
  const endDay = Math.max(start, daysBetween(win.from, span.end));
  return { left: (start / win.days) * 100, width: ((endDay - start + 1) / win.days) * 100 };
}

const PRIO = { high: 0, medium: 1, low: 2 } as const;
export type Sortable = { title: string; due_date: string | null; priority: keyof typeof PRIO; assignee_name: string | null };
export const SORTS = { due: "Due date", priority: "Priority", assignee: "Assignee", title: "Title" } as const;
export type SortKey = keyof typeof SORTS;
export const isSort = (v: unknown): v is SortKey => typeof v === "string" && v in SORTS;

/** List view sort. Tasks without a due date or assignee go last; ties break on title. */
export function sortTasks<T extends Sortable>(tasks: T[], by: SortKey) {
  const key = (t: T): string | number => {
    if (by === "due") return t.due_date ?? "9999-99-99";
    if (by === "priority") return PRIO[t.priority];
    if (by === "assignee") return t.assignee_name?.toLowerCase() ?? "￿";
    return t.title.toLowerCase();
  };
  return [...tasks].sort((a, b) => {
    const x = key(a), y = key(b);
    return x < y ? -1 : x > y ? 1 : a.title.localeCompare(b.title);
  });
}
