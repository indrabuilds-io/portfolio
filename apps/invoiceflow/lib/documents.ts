/**
 * Estimates, credit notes, recurring schedules and expense categories. Pure functions, unit tested.
 */
import type { Status } from "./money.ts";

export type Kind = "invoice" | "estimate" | "credit";
export const KINDS: Kind[] = ["invoice", "estimate", "credit"];
export const KIND_TITLE: Record<Kind, string> = { invoice: "INVOICE", estimate: "ESTIMATE", credit: "CREDIT NOTE" };
export const KIND_NAME: Record<Kind, string> = { invoice: "invoice", estimate: "estimate", credit: "credit note" };

/** An estimate's state. It "expires" after its valid-until date unless the client already decided. */
export function estimateStatus(e: { base: "draft" | "sent" | "void"; accepted: boolean; declined: boolean; converted: boolean; valid_until: string }, today: string): Status {
  if (e.base === "void") return "void";
  if (e.base === "draft") return "draft";
  if (e.converted) return "converted";
  if (e.accepted) return "accepted";
  if (e.declined) return "declined";
  return e.valid_until < today ? "expired" : "sent";
}

export const creditStatus = (base: "draft" | "sent" | "void"): Status => (base === "sent" ? "issued" : base);

/** A credit note can take off at most what is still owed on the invoice (refunds of paid money are out of scope). */
export function creditCheck(creditTotal: number, invoice: { total: number; paid: number; credited: number }) {
  const room = Math.max(0, invoice.total - invoice.paid - invoice.credited);
  if (creditTotal <= 0) return { error: "The credit note total must be more than zero." };
  if (creditTotal > room) return { error: `A credit note can take off at most the ${(room / 100).toFixed(2)} still owed on the invoice.` };
  return { ok: true as const };
}

// ---------- Recurring ----------

export const EVERY = [1, 3, 6, 12] as const;
export const EVERY_LABEL: Record<number, string> = { 1: "Every month", 3: "Every 3 months", 6: "Every 6 months", 12: "Every year" };

/** Adds months, keeping the day where possible: 31 Jan + 1 month = 28 (or 29) Feb, then 31 Mar again from the anchor day. */
export function addMonths(date: string, months: number, anchorDay = Number(date.slice(8, 10))) {
  const [y, m] = [Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1 + months];
  const year = y + Math.floor(m / 12);
  const month = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(Math.min(anchorDay, last)).padStart(2, "0")}`;
}

/** Dates to create invoices for (at most `cap`, so a long pause does not flood the drafts), and the next date after them. */
export function runsDue(s: { next_on: string; every: number; anchor_day: number }, today: string, cap = 3) {
  const dates: string[] = [];
  let next = s.next_on;
  while (next <= today && dates.length < cap) {
    dates.push(next);
    next = addMonths(next, s.every, s.anchor_day);
  }
  while (next <= today) next = addMonths(next, s.every, s.anchor_day); // skip the rest of a long pause
  return { dates, next };
}

// ---------- Expense category suggestions ----------

const RULES: [RegExp, string][] = [
  [/\b(figma|adobe|notion|github|slack|google workspace|microsoft|dropbox|zoom|canva|aws|vercel|hosting|domain|software|licen[cs]e|saas|subscription)\b/i, "Software"],
  [/\b(rent|cowork|office|desk|wework|regus)\b/i, "Rent"],
  [/\b(train|flight|airline|air|taxi|uber|lyft|bolt|hotel|airbnb|rail|bus|fuel|parking|travel|tickets?)\b/i, "Travel"],
  [/\b(lunch|dinner|breakfast|cafe|café|coffee|restaurant|meal|food|pizza)\b/i, "Meals"],
  [/\b(laptop|monitor|keyboard|mouse|desk|chair|camera|stand|phone|equipment|apple store|hardware)\b/i, "Equipment"],
  [/\b(course|conference|workshop|training|book|udemy|coursera|ticket to)\b/i, "Training"],
  [/\b(accountant|lawyer|legal|solicitor|consultant|bookkeep|tax advi[sc]e|notary)\b/i, "Professional fees"],
];

/**
 * Suggests a category: first from how this vendor was filed before (most often wins), then from words in the name.
 * Returns null when there is nothing to go on, so the person simply chooses.
 */
export function suggestCategory(vendor: string, history: { vendor: string; category: string }[], categories: string[]) {
  const v = vendor.trim().toLowerCase();
  if (v.length < 2) return null;
  const same = history.filter((h) => h.vendor.trim().toLowerCase() === v && categories.includes(h.category));
  if (same.length) {
    const counts = new Map<string, number>();
    for (const h of same) counts.set(h.category, (counts.get(h.category) ?? 0) + 1);
    const [category, n] = [...counts].sort((a, b) => b[1] - a[1])[0]!;
    return { category, why: `You filed ${vendor.trim()} under ${category} ${n === 1 ? "once" : `${n} times`} before` };
  }
  const words = vendor.replace(/(\w{3,})s\b/gi, "$1"); // "accountants" → "accountant", "flights" → "flight"
  for (const [re, category] of RULES) {
    if ((re.test(vendor) || re.test(words)) && categories.includes(category)) return { category, why: `Looks like ${category.toLowerCase()} from the name` };
  }
  return null;
}
