/**
 * G12c built-in bill reader (pure, unit tested): finds the vendor, invoice number, date, total, tax and currency
 * in the text of a supplier's invoice. It only proposes values; a person checks them before anything is saved.
 */
import { bankAmount, bankDate } from "./g12b-rules.ts";

export type BillFields = {
  vendor: string; number: string; date: string | null; total: number | null; tax: number | null; currency: string | null;
};
export type BillReading = BillFields & { found: string[]; missing: string[] };

const MONEY = /([€$£₹]|\b(?:USD|EUR|GBP|INR|CAD|AUD|CHF|JPY|SGD|AED)\b)?\s*(-?\(?\d{1,3}(?:[ ,.]\d{3})*(?:[.,]\d{1,2})?\)?|-?\d+(?:[.,]\d{1,2})?)\s*([€$£₹]|\b(?:USD|EUR|GBP|INR|CAD|AUD|CHF|JPY|SGD|AED)\b)?/;
const SYMBOL: Record<string, string> = { "€": "EUR", "$": "USD", "£": "GBP", "₹": "INR" };
const DATE_IN_LINE = /(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{1,2} [A-Za-z]{3,9} \d{4}|[A-Za-z]{3,9} \d{1,2},? \d{4})/;

const lines = (text: string) => text.replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);

/** "March 4, 2026" too (bankDate covers ISO, day-first, "4 Mar 2026"). */
function readDate(raw: string, order: "dmy" | "mdy") {
  const m = /^([A-Za-z]{3,9}) (\d{1,2}),? (\d{4})$/.exec(raw.trim());
  if (m) return bankDate(`${m[2]} ${m[1]!.slice(0, 3)} ${m[3]}`);
  return bankDate(raw, order);
}

/** The amount on a line after a label like "Total" (the last amount on the line wins: "Total (3 items) 1,250.00"). */
function amountAfter(line: string) {
  const parts = [...line.matchAll(new RegExp(MONEY.source, "g"))].filter((m) => /\d/.test(m[2] ?? ""));
  const last = parts.at(-1);
  if (!last) return null;
  const cents = bankAmount(last[2]!);
  const cur = last[1] ?? last[3] ?? null;
  return cents === null ? null : { cents, currency: cur ? SYMBOL[cur] ?? cur.toUpperCase() : null };
}

export function readBill(text: string, order: "dmy" | "mdy" = "dmy"): BillReading {
  const ls = lines(text).slice(0, 400);
  const found: string[] = [];
  const pick = (re: RegExp) => ls.find((l) => re.test(l));

  // Total: what the bill costs. "Grand total" / "Total" first (never "Subtotal" or a tax line); "Amount due" only when
  // there is no total, because a bill that is already paid says "Amount due 0.00". Zero amounts are skipped.
  let total: number | null = null;
  let currency: string | null = null;
  for (const re of [/\b(grand total|total amount|invoice total)\b/i, /^(?!.*sub ?total)(?!.*\btax\b)(?!.*\bdue\b).*\btotal\b/i,
    /\b(amount due|balance due|total due|amount payable)\b/i]) {
    const l = [...ls].reverse().find((x) => re.test(x) && (amountAfter(x)?.cents ?? 0) !== 0);
    if (l) {
      const a = amountAfter(l)!;
      total = Math.abs(a.cents);
      currency = a.currency;
      found.push(`total from “${l.slice(0, 60)}”`);
      break;
    }
  }
  const taxLine = ls.find((l) => /\b(vat|gst|sales tax|tax)\b/i.test(l) && !/\b(tax id|vat (no|number|reg)|gstin|tax number)\b/i.test(l) && amountAfter(l));
  const tax = taxLine ? Math.abs(amountAfter(taxLine)!.cents) : null;
  if (!currency) {
    const code = /\b(USD|EUR|GBP|INR|CAD|AUD|CHF|JPY|SGD|AED)\b/.exec(text)?.[1];
    const sym = /[€$£₹]/.exec(text)?.[0];
    currency = code ?? (sym ? SYMBOL[sym]! : null);
  }

  const numLine = pick(/\b(invoice|bill|receipt)\s*(no\.?|number|#|nr\.?)\s*[:#]?\s*[A-Z0-9][A-Z0-9/-]{1,30}/i);
  const number = numLine ? (/\b(?:invoice|bill|receipt)\s*(?:no\.?|number|#|nr\.?)\s*[:#]?\s*([A-Z0-9][A-Z0-9/-]{1,30})/i.exec(numLine)?.[1] ?? "") : "";
  if (number) found.push(`number ${number}`);

  const dateLine = pick(/\b(invoice date|date of issue|issue date|issued|bill date|date)\b/i) ?? ls.find((l) => DATE_IN_LINE.test(l));
  const rawDate = dateLine ? DATE_IN_LINE.exec(dateLine)?.[1] ?? null : null;
  const date = rawDate ? readDate(rawDate, order) : null;
  if (date) found.push(`date ${date}`);

  // Vendor: the first line that looks like a name (not a label, number, address line, email or "Invoice").
  const vendor = ls.find((l) => l.length >= 2 && l.length <= 60 && !/\d{3,}|@|https?:|www\./i.test(l)
    && !/^(invoice|tax invoice|bill|receipt|statement|bill to|ship to|to|from|date|page)\b/i.test(l)
    && !/^(thank|thanks|payment|terms|description|qty|quantity|item|notes?|total|subtotal|due)\b/i.test(l) && /[A-Za-z]{2}/.test(l))
    ?.replace(/^from:?\s*/i, "") ?? "";
  if (vendor) found.push(`vendor “${vendor}”`);

  const missing = [!vendor && "vendor", !date && "date", total === null && "total"].filter(Boolean) as string[];
  return { vendor, number, date, total, tax, currency, found, missing };
}

/** Checks values from any reader (built-in or AI) before they reach the form. */
export function tidyBill(f: Partial<BillFields>, today: string): BillFields & { warnings: string[] } {
  const warnings: string[] = [];
  const vendor = String(f.vendor ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const number = String(f.number ?? "").replace(/[^\w/-]/g, "").slice(0, 40);
  // A real calendar day only (30 February is refused, not rolled over to March).
  let date = typeof f.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f.date)
    && bankDate(f.date) === f.date ? f.date : null;
  if (date && date > today) { warnings.push(`The bill date ${date} is in the future, so today is used. Check it.`); date = today; }
  const total = Number.isInteger(f.total) && (f.total as number) > 0 && (f.total as number) < 1e11 ? (f.total as number) : null;
  const tax = Number.isInteger(f.tax) && (f.tax as number) >= 0 && (total === null || (f.tax as number) < total) ? (f.tax as number) : null;
  const currency = typeof f.currency === "string" && /^[A-Z]{3}$/.test(f.currency) ? f.currency : null;
  return { vendor, number, date, total, tax, currency, warnings };
}
