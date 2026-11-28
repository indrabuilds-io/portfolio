/**
 * G12b rules (pure, unit tested): reading a bank statement CSV, suggesting matches with payments and
 * invoices, and date-range report summaries. Amounts are whole cents; currencies are never converted.
 */
import { money } from "./money.ts";

// ---------- Bank statement CSV ----------

export type BankLine = { row: number; date: string; description: string; amount: number };

function splitCsv(text: string, delim: string) {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** "1,234.50", "-45.00", "(45.00)", "1.234,50" → cents. */
export function bankAmount(raw: string): number | null {
  let s = raw.trim().replace(/[\s$€£₹]/g, "").replace(/(USD|EUR|GBP|INR)$/i, "");
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); } else if (s.startsWith("+")) s = s.slice(1);
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s) || /^\d+,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const c = Math.round(Number(s) * 100);
  return neg ? -c : c;
}

/** "2026-11-03", "03/11/2026" (day first), "11/03/2026" with order "mdy", "3 Nov 2026" → ISO date. */
export function bankDate(raw: string, order: "dmy" | "mdy" = "dmy"): string | null {
  const s = raw.trim();
  const iso = (y: number, m: number, d: number) => {
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
  };
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return iso(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return order === "mdy" ? iso(+m[3]!, +m[1]!, +m[2]!) : iso(+m[3]!, +m[2]!, +m[1]!);
  m = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})$/.exec(s);
  if (m) {
    const mi = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[2]!.toLowerCase());
    return mi < 0 ? null : iso(+m[3]!, mi + 1, +m[1]!);
  }
  return null;
}

const find = (headers: string[], words: RegExp) => headers.findIndex((h) => words.test(h.trim().toLowerCase()));

/**
 * Reads a bank export. Columns are found by their names: a date, a description, and either one amount
 * column (money in positive) or separate "paid in"/"paid out" columns. Only money coming in is kept.
 */
export function parseBankCsv(text: string, order: "dmy" | "mdy" = "dmy"): { lines: BankLine[]; skipped: number } | { error: string } {
  const clean = text.replace(/^﻿/, "");
  const first = clean.split(/\r?\n/, 1)[0] ?? "";
  const delim = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : first.includes("\t") ? "\t" : ",";
  const rows = splitCsv(clean, delim);
  if (rows.length < 2) return { error: "The file has no lines under the header row." };
  if (rows.length > 5001) return { error: "Up to 5,000 lines per statement." };
  const h = rows[0]!;
  const di = find(h, /^(date|booking date|transaction date|value date|posted|posting date)$/);
  const ti = find(h, /(description|details|narrative|reference|memo|payee|text)/);
  const ai = find(h, /^(amount|value|amount \(.*\))$/);
  const ii = find(h, /(paid in|credit|money in|deposit)/);
  if (di < 0) return { error: "No date column found (call it Date)." };
  if (ti < 0) return { error: "No description column found (call it Description, Details or Reference)." };
  if (ai < 0 && ii < 0) return { error: "No amount column found (call it Amount, or Paid in)." };
  const lines: BankLine[] = [];
  let skipped = 0;
  rows.slice(1).forEach((r, k) => {
    const date = bankDate(r[di] ?? "", order);
    const amount = bankAmount((ai >= 0 ? r[ai] : r[ii]) ?? "");
    if (!date || amount === null) { skipped++; return; }
    if (amount <= 0) return; // money going out is not a client payment
    lines.push({ row: k + 2, date, description: (r[ti] ?? "").trim().slice(0, 300), amount });
  });
  if (!lines.length) return { error: skipped ? "No line could be read: check the date and amount formats." : "No money coming in was found in this file." };
  return { lines, skipped };
}

// ---------- Match suggestions ----------

export type PayCandidate = { id: string; invoice_id: string; label: string; client: string | null; amount: number; paid_on: string; matched: boolean };
export type OpenCandidate = { id: string; label: string; number: number; client: string | null; balance: number };
export type Suggestion =
  | { kind: "payment"; paymentId: string; invoiceId: string; label: string; why: string; score: number }
  | { kind: "invoice"; invoiceId: string; label: string; amount: number; why: string; score: number };

const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400_000;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Does the bank text mention the invoice (INV-0012, INV12, "invoice 12") or the client's name? */
function mentions(desc: string, label: string, number: number, client: string | null) {
  const d = norm(desc);
  const byLabel = d.includes(norm(label)) || (number > 0 && new RegExp(`(inv|invoice)0*${number}(?!\\d)`).test(d));
  const byClient = !!client && norm(client).length >= 4 && d.includes(norm(client).slice(0, Math.min(12, norm(client).length)));
  return { byLabel, byClient };
}

/**
 * Best candidates for one bank line, best first:
 *  - a payment already recorded with the same amount within 7 days (and not matched yet) → link it;
 *  - otherwise an open invoice whose balance equals the amount, or whose number is in the text → record it.
 * Only exact amounts are suggested for payments; an invoice named in the text may take a part payment.
 */
export function suggestMatches(line: { date: string; description: string; amount: number }, payments: PayCandidate[], open: OpenCandidate[]): Suggestion[] {
  const out: Suggestion[] = [];
  for (const p of payments) {
    if (p.matched || p.amount !== line.amount || days(p.paid_on, line.date) > 7) continue;
    const m = mentions(line.description, p.label, 0, p.client);
    const score = 60 + (m.byLabel ? 30 : 0) + (m.byClient ? 10 : 0) - days(p.paid_on, line.date);
    out.push({ kind: "payment", paymentId: p.id, invoiceId: p.invoice_id, label: p.label, score,
      why: `Same amount, recorded ${days(p.paid_on, line.date) === 0 ? "the same day" : `${days(p.paid_on, line.date)} day(s) apart`}${m.byLabel ? `, ${p.label} in the text` : m.byClient ? ", client name in the text" : ""}.` });
  }
  for (const i of open) {
    const m = mentions(line.description, i.label, i.number, i.client);
    const exact = i.balance === line.amount;
    if (!exact && !m.byLabel) continue;
    if (line.amount > i.balance && !exact) continue;
    const score = (exact ? 40 : 0) + (m.byLabel ? 45 : 0) + (m.byClient ? 10 : 0);
    out.push({ kind: "invoice", invoiceId: i.id, label: i.label, amount: Math.min(line.amount, i.balance), score,
      why: [exact && "amount equals what is owed", m.byLabel && `${i.label} is in the text`, m.byClient && "client name in the text", !exact && "part payment"].filter(Boolean).join(", ") + "." });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 3);
}

// ---------- Reports ----------

export const inRange = (d: string, from: string, to: string) => d >= from && d <= to;

/** Default range: the current calendar month up to today. */
export function defaultRange(today: string) {
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

export function validRange(from: string | undefined, to: string | undefined, today: string) {
  const ok = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  if (!ok(from) || !ok(to)) return { ...defaultRange(today), note: null as string | null };
  if (from! > to!) return { from: to!, to: from!, note: "The dates were the wrong way round, so they were swapped." };
  return { from: from!, to: to!, note: null };
}

type Inv = { kind: string; status: string; issue_date: string; due_date: string; currency: string; total: number; balance: number; client: string | null };

/** Invoices issued in the range: count and value per status and per currency. */
export function invoiceSummary(invs: Inv[], from: string, to: string) {
  const list = invs.filter((i) => i.kind === "invoice" && i.status !== "draft" && i.status !== "void" && inRange(i.issue_date, from, to));
  const byCurrency = new Map<string, { total: number; open: number; count: number }>();
  for (const i of list) {
    const c = byCurrency.get(i.currency) ?? { total: 0, open: 0, count: 0 };
    c.count++; c.total += i.total; c.open += i.balance;
    byCurrency.set(i.currency, c);
  }
  const byStatus = new Map<string, number>();
  for (const i of list) byStatus.set(i.status, (byStatus.get(i.status) ?? 0) + 1);
  return { count: list.length, byCurrency: [...byCurrency].map(([currency, v]) => ({ currency, ...v })), byStatus: [...byStatus] };
}

/** What is still owed on a day: per currency, in age buckets, and per client (largest first). */
export function outstandingSummary(invs: Inv[], asOf: string) {
  const open = invs.filter((i) => i.kind === "invoice" && i.balance > 0 && !["draft", "void"].includes(i.status) && i.issue_date <= asOf);
  const late = (i: Inv) => Math.round((Date.parse(asOf) - Date.parse(i.due_date)) / 86400_000);
  const buckets = ["Not due yet", "1–30 days late", "31–60 days late", "60+ days late"];
  const bucketOf = (i: Inv) => (late(i) <= 0 ? 0 : late(i) <= 30 ? 1 : late(i) <= 60 ? 2 : 3);
  const currencies = [...new Set(open.map((i) => i.currency))].sort();
  return {
    count: open.length,
    byCurrency: currencies.map((c) => {
      const mine = open.filter((i) => i.currency === c);
      const clients = new Map<string, number>();
      for (const i of mine) clients.set(i.client ?? "No client", (clients.get(i.client ?? "No client") ?? 0) + i.balance);
      return {
        currency: c,
        total: mine.reduce((a, i) => a + i.balance, 0),
        aging: buckets.map((label, k) => ({ label, amount: mine.filter((i) => bucketOf(i) === k).reduce((a, i) => a + i.balance, 0) })),
        clients: [...clients].sort((a, b) => b[1] - a[1]),
      };
    }),
  };
}

/** CSV cell safe for spreadsheets (quotes doubled, formulas neutralised). */
export function csvCell(v: string | number) {
  const s = String(v);
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}
export const csvRows = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
export const plainMoney = (cents: number) => (cents / 100).toFixed(2);
export const say = (cents: number, currency: string) => money(cents, currency);
