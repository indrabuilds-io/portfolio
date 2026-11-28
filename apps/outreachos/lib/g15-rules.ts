/**
 * G15 rules (pure, unit tested): salary parsing, posting date and freshness, list filters, the daily application
 * limit and response rates. Dates are YYYY-MM-DD (UTC days).
 */

const day = (d: string) => Date.parse(`${d}T00:00:00Z`);
const daysBetween = (a: string, b: string) => Math.round((day(b) - day(a)) / 86_400_000);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

// ---------- Salary ----------
export const CURRENCIES = ["USD", "EUR", "GBP", "INR", "CAD", "AUD"] as const;
export type Currency = (typeof CURRENCIES)[number];
export type Salary = { currency: Currency; low: number; high: number; period: "year" | "month" | "hour"; yearlyLow: number; yearlyHigh: number };

const SYMBOL: Record<string, Currency> = { $: "USD", "€": "EUR", "£": "GBP", "₹": "INR", usd: "USD", eur: "EUR", gbp: "GBP", inr: "INR", cad: "CAD", aud: "AUD" };

/**
 * "$120k–$150k / year", "€60,000 - 75,000", "₹25 LPA", "£45/hr", "INR 18-24 lakh" → numbers per year in that currency.
 * "$" means USD unless the text says CAD or AUD. Nothing is converted between currencies.
 */
export function parseSalary(text: string): Salary | null {
  const t = text.toLowerCase();
  const sym = t.match(/(cad|aud|usd|eur|gbp|inr|\$|€|£|₹)/);
  if (!sym) return null;
  let currency = SYMBOL[sym[1]!]!;
  if (sym[1] === "$" && /\bcad\b|c\$/.test(t)) currency = "CAD";
  if (sym[1] === "$" && /\baud\b|a\$/.test(t)) currency = "AUD";
  const nums = [...t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|lpa|lakhs?|l\b)?/g)]
    .map((m) => {
      let n = Number(m[1]!.replace(/,/g, ""));
      const unit = m[2];
      if (unit === "k") n *= 1000;
      if (unit && /^(lpa|lakhs?|l)$/.test(unit)) n *= 100_000;
      return { n, unit };
    })
    .filter((x) => x.n >= 1);
  if (!nums.length) return null;
  // "18-24 lakh": the unit written once applies to both numbers.
  const lastUnit = nums.at(-1)!.unit;
  if (nums.length === 2 && !nums[0]!.unit && lastUnit) nums[0]!.n *= lastUnit === "k" ? 1000 : 100_000;
  const low = nums[0]!.n, high = nums[1]?.n ?? low;
  const period = /\/\s*(?:hr|hour)|per hour|hourly/.test(t) ? "hour" : /\/\s*(?:mo|month)|per month|monthly/.test(t) ? "month" : "year";
  const f = period === "hour" ? 2080 : period === "month" ? 12 : 1;
  return { currency, low: Math.min(low, high), high: Math.max(low, high), period, yearlyLow: Math.min(low, high) * f, yearlyHigh: Math.max(low, high) * f };
}

// ---------- Posting date and freshness ----------
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "Posted 3 days ago", "posted today/yesterday", "Posted: 2026-11-20", "Posted on Nov 20, 2026", "20 November 2026". */
export function detectPosted(text: string, today: string): string | null {
  const t = text.toLowerCase();
  const near = t.match(/posted[^.\n]{0,20}?\b(today|just now|yesterday|(\d{1,3})\+?\s*(hour|day|week|month)s?\s+ago)/);
  if (near) {
    if (near[1] === "today" || near[1] === "just now" || near[3] === "hour") return today;
    if (near[1] === "yesterday") return iso(day(today) - 86_400_000);
    const n = Number(near[2]);
    const per = near[3] === "day" ? 1 : near[3] === "week" ? 7 : 30;
    return iso(day(today) - n * per * 86_400_000);
  }
  const isoDate = t.match(/posted[^\n]{0,20}?(\d{4}-\d{2}-\d{2})/);
  if (isoDate && !Number.isNaN(day(isoDate[1]!))) return isoDate[1]!;
  const named = t.match(/posted[^\n]{0,20}?(?:(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})|([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4}))/);
  if (named) {
    const [d, m, y] = named[1] ? [named[1], named[2]!, named[3]!] : [named[5]!, named[4]!, named[6]!];
    const mi = MONTHS.indexOf(m);
    if (mi >= 0) return `${y}-${String(mi + 1).padStart(2, "0")}-${String(Number(d)).padStart(2, "0")}`;
  }
  return null;
}

export const STALE_DAYS = 30;
/** Age from the posting date, or from when it was saved if the post gave no date. Stale = older than 30 days. */
export function freshness(postedOn: string | null, savedOn: string, today: string) {
  const from = postedOn ?? savedOn;
  const days = Math.max(0, daysBetween(from, today));
  return { days, stale: days > STALE_DAYS, known: postedOn !== null, label: days === 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago` };
}

// ---------- Filters ----------
export type JobFilters = { maxYears?: number; salaryMin?: number; currency?: Currency; location?: string; role?: string; within?: number; hideStale?: boolean };
type FilterJob = { title: string; seniority: string; location: string; min_years: number | null; salary: string; posted_on: string | null; created_at: string };

/** True when a job passes every filter that is set. Unknowns pass "max years" but not "salary at least". */
export function passes(j: FilterJob, f: JobFilters, today: string): boolean {
  if (f.maxYears !== undefined && j.min_years !== null && j.min_years > f.maxYears) return false;
  if (f.salaryMin !== undefined) {
    const s = parseSalary(j.salary);
    if (!s || s.currency !== (f.currency ?? "USD") || s.yearlyHigh < f.salaryMin) return false;
  }
  if (f.location && !j.location.toLowerCase().includes(f.location.toLowerCase())) return false;
  if (f.role) {
    const words = f.role.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = `${j.title} ${j.seniority}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return false;
  }
  const fr = freshness(j.posted_on, j.created_at.slice(0, 10), today);
  if (f.within !== undefined && fr.days > f.within) return false;
  if (f.hideStale && fr.stale) return false;
  return true;
}

/** Reads filters from the address bar; anything malformed is ignored. */
export function readFilters(sp: Record<string, string | undefined>): JobFilters {
  const int = (v: string | undefined, max: number) => (v && /^\d{1,9}$/.test(v) && Number(v) <= max ? Number(v) : undefined);
  const cur = CURRENCIES.find((c) => c === sp.cur);
  return {
    maxYears: int(sp.years, 40), salaryMin: int(sp.salary, 100_000_000), currency: cur ?? "USD",
    location: sp.loc?.trim().slice(0, 60) || undefined, role: sp.role?.trim().slice(0, 60) || undefined,
    within: int(sp.within, 365), hideStale: sp.fresh === "1" || undefined,
  };
}

// ---------- Daily application limit ----------
/** Applying in bulk to everything lowers quality: a personal daily cap (1–50, default 10). */
export function overLimit(appliedToday: number, limit: number): string | null {
  return appliedToday >= limit
    ? `You have applied to ${appliedToday} job${appliedToday === 1 ? "" : "s"} today, your daily limit. Quality beats volume: come back tomorrow, or change the limit on your profile.`
    : null;
}

// ---------- Response rates ----------
export type AppRow = { source: string; remote: string; replied: boolean };
export type Rate = { key: string; sent: number; replied: number; pct: number | null };

/** Share of applications that got any answer (a reply, an interview or an offer), by source and by work type. Under 3 sent: no %. */
export function responseRates(rows: AppRow[]) {
  const group = (by: (r: AppRow) => string): Rate[] => {
    const m = new Map<string, { sent: number; replied: number }>();
    for (const r of rows) { const k = by(r); const g = m.get(k) ?? { sent: 0, replied: 0 }; g.sent++; if (r.replied) g.replied++; m.set(k, g); }
    return [...m.entries()].map(([key, g]) => ({ key, ...g, pct: g.sent >= 3 ? Math.round((g.replied / g.sent) * 100) : null }))
      .sort((a, b) => b.sent - a.sent || a.key.localeCompare(b.key));
  };
  return { bySource: group((r) => r.source), byType: group((r) => r.remote), total: { sent: rows.length, replied: rows.filter((r) => r.replied).length } };
}
