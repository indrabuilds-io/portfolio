/** Invoice maths in whole cents. Pure functions, unit-tested. */

export type Line = { description: string; qty: number; unit_cents: number; tax_rate: number };
export type Totals = { subtotal: number; tax: number; total: number; byRate: { rate: number; base: number; tax: number }[] };

/** Line amount = qty × unit price, rounded to the cent (qty may be 1.5 hours). */
export const lineAmount = (l: Pick<Line, "qty" | "unit_cents">) => Math.round(l.qty * l.unit_cents);

/** Tax is worked out per rate on the summed base (how most tax authorities expect it). */
export function totals(lines: Line[]): Totals {
  const rates = new Map<number, number>();
  let subtotal = 0;
  for (const l of lines) {
    const a = lineAmount(l);
    subtotal += a;
    rates.set(l.tax_rate, (rates.get(l.tax_rate) ?? 0) + a);
  }
  const byRate = [...rates]
    .filter(([rate]) => rate > 0)
    .sort((a, b) => a[0] - b[0])
    .map(([rate, base]) => ({ rate, base, tax: Math.round((base * rate) / 100) }));
  const tax = byRate.reduce((a, r) => a + r.tax, 0);
  return { subtotal, tax, total: subtotal + tax, byRate };
}

export type Status = "draft" | "sent" | "partial" | "paid" | "overdue" | "void"
  // estimates and credit notes
  | "accepted" | "declined" | "expired" | "converted" | "issued";

export function statusOf(inv: { base: "draft" | "sent" | "void"; total: number; paid: number; due_date: string }, today: string): Status {
  if (inv.base === "void") return "void";
  if (inv.base === "draft") return "draft";
  if (inv.total > 0 && inv.paid >= inv.total) return "paid";
  if (inv.due_date < today) return "overdue";
  return inv.paid > 0 ? "partial" : "sent";
}

export function money(cents: number, currency = "USD") {
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(cents / 100);
}

/** "1,234.50" / "$1,234.5" / "1234" → cents, or null. */
export function parseMoney(s: string): number | null {
  const t = s.replace(/[\s$€£₹,]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ---------- G12a: several currencies, one payment across several invoices ----------

/** Adds amounts per currency (never converted) and writes them as "€1,200.00 + $300.00", the main currency first. */
export function sumByCurrency(items: { currency: string; amount: number }[], main?: string) {
  const by = new Map<string, number>();
  for (const i of items) by.set(i.currency, (by.get(i.currency) ?? 0) + i.amount);
  const list = [...by].filter(([, a]) => a !== 0).sort((a, b) => (a[0] === main ? -1 : b[0] === main ? 1 : a[0].localeCompare(b[0])));
  return { list, text: list.length ? list.map(([c, a]) => money(a, c)).join(" + ") : money(0, main ?? "USD") };
}

export const isCurrency = (c: string) => /^[A-Z]{3}$/.test(c) && Intl.supportedValuesOf("currency").includes(c);

/**
 * Splits one payment over open invoices, oldest due date first (then lowest number).
 * Returns what goes to each invoice and anything left over (more paid than owed).
 */
export function allocatePayment(amount: number, invoices: { id: string; due_date: string; number: number; balance: number }[]) {
  const order = [...invoices].filter((i) => i.balance > 0).sort((a, b) => a.due_date.localeCompare(b.due_date) || a.number - b.number);
  let left = amount;
  const parts: { id: string; amount: number }[] = [];
  for (const i of order) {
    if (left <= 0) break;
    const take = Math.min(left, i.balance);
    parts.push({ id: i.id, amount: take });
    left -= take;
  }
  return { parts, left };
}

/** Checks a hand-edited split: every part within that invoice's balance, and the parts add up to the payment exactly. */
export function checkSplit(amount: number, parts: { id: string; amount: number }[], balances: Map<string, number>) {
  if (!parts.length) return "Put some of the payment on at least one invoice.";
  if (new Set(parts.map((p) => p.id)).size !== parts.length) return "The same invoice is listed twice.";
  for (const p of parts) {
    const b = balances.get(p.id);
    if (b === undefined) return "One of those invoices is not open for this client and currency.";
    if (!Number.isInteger(p.amount) || p.amount <= 0) return "Amounts must be above zero.";
    if (p.amount > b) return "One amount is more than that invoice still owes.";
  }
  const sum = parts.reduce((a, p) => a + p.amount, 0);
  if (sum !== amount) return `The parts add up to ${(sum / 100).toFixed(2)}, but the payment is ${(amount / 100).toFixed(2)}.`;
  return null;
}
