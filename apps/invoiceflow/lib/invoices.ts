import "server-only";
import { sql } from "@p10/core/db.ts";
import { addDays, isCurrency, money, parseMoney, statusOf, sumByCurrency, totals, type Line, type Status, type Totals } from "./money.ts";
import { PdfPage, buildPdf } from "./pdf.ts";
import { newToken } from "./seed.ts";
import { KIND_TITLE, creditCheck, creditStatus, estimateStatus, type Kind } from "./documents.ts";
import { notify } from "@p10/core/notify.ts";

/**
 * Invoicing data, scoped to the signed-in workspace. Amounts are whole cents.
 * Sent invoices are locked: only drafts can be edited (like real accounting tools).
 * Rule: inside sql().begin(tx => …) only `tx` is used.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);
export const today = () => new Date().toISOString().slice(0, 10);

export type Settings = {
  business_name: string; address: string; email: string; tax_id: string; payment_details: string;
  default_tax: number; terms_days: number; prefix: string; currency: string; estimate_prefix: string; credit_prefix: string;
};
export const prefixFor = (s: Settings, k: Kind) => (k === "estimate" ? s.estimate_prefix : k === "credit" ? s.credit_prefix : s.prefix);
export const labelFor = (s: Settings, k: Kind, n: number) => `${prefixFor(s, k)}${String(n).padStart(4, "0")}`;
/** currency null = the business's default currency (Settings). */
export type Client = { id: string; name: string; email: string; address: string; currency: string | null };
export type Invoice = {
  id: string; number: number; label: string; client_id: string | null; client_name: string | null; client_email: string | null; client_address: string | null;
  issue_date: string; due_date: string; base: "draft" | "sent" | "void"; notes: string; token: string; sent_at: Date | null; viewed_at: Date | null;
  /** Each invoice keeps its own currency (G12a); amounts are never converted. */
  currency: string;
  created_on: string; sent_on: string | null; viewed_on: string | null;
  kind: Kind; related_id: string | null; related_label: string | null; accepted_at: Date | null; declined_at: Date | null; schedule_id: string | null;
  /** Credit notes issued against this invoice. */
  credits: { id: string; label: string; total: number; on: string }[]; credited: number;
  lines: (Line & { id: string })[]; payments: { id: string; amount_cents: number; paid_on: string; method: string }[];
  totals: Totals; paid: number; balance: number; status: Status;
};

export async function getSettings(ws: string): Promise<Settings> {
  const [s] = await sql()`select business_name, address, email, tax_id, payment_details, default_tax::float as default_tax, terms_days, prefix, currency,
    estimate_prefix, credit_prefix
    from iv_settings where workspace_id = ${ws}`;
  if (s) return s as unknown as Settings;
  const [w] = await sql()`select name from core_workspaces where id = ${ws}`;
  await sql()`insert into iv_settings (workspace_id, business_name) values (${ws}, ${(w?.name as string) ?? "My business"}) on conflict do nothing`;
  return getSettings(ws);
}

export async function updateSettings(ws: string, input: Record<string, string>) {
  const cur = await getSettings(ws);
  const tax = Number(input.default_tax ?? cur.default_tax);
  const terms = Number(input.terms_days ?? cur.terms_days);
  if (!Number.isFinite(tax) || tax < 0 || tax > 100) return { error: "Tax must be between 0 and 100%." };
  if (!Number.isInteger(terms) || terms < 0 || terms > 365) return { error: "Payment terms must be 0 to 365 days." };
  const currency = (input.currency ?? cur.currency).trim().toUpperCase();
  // Intl formats any well-formed 3-letter code (even "XYZ"), so check against the real ISO list.
  if (!Intl.supportedValuesOf("currency").includes(currency)) {
    return { error: "That currency code is not recognised (use e.g. USD, EUR, GBP, INR)." };
  }
  await sql()`update iv_settings set business_name = ${clean(input.business_name ?? "", 80) || cur.business_name},
    address = ${clean(input.address ?? cur.address, 300)}, email = ${clean(input.email ?? cur.email, 160)}, tax_id = ${clean(input.tax_id ?? cur.tax_id, 60)},
    payment_details = ${clean(input.payment_details ?? cur.payment_details, 500)}, default_tax = ${tax}, terms_days = ${terms},
    prefix = ${clean(input.prefix ?? cur.prefix, 12)}, currency = ${currency},
    estimate_prefix = ${clean(input.estimate_prefix ?? cur.estimate_prefix, 12) || "EST-"}, credit_prefix = ${clean(input.credit_prefix ?? cur.credit_prefix, 12) || "CN-"}
    where workspace_id = ${ws}`;
  return { ok: true as const };
}

export async function listClients(ws: string) {
  const rows = await sql()`select id, name, email, address, currency from iv_clients where workspace_id = ${ws} order by name`;
  return rows as unknown as Client[];
}

export async function createClient(ws: string, input: { name: string; email: string; address: string; currency?: string }) {
  const name = clean(input.name, 80);
  if (!name) return { error: "Please add the client's name." };
  const email = clean(input.email, 160);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Please enter a valid email." };
  const currency = (input.currency ?? "").trim().toUpperCase() || null;
  if (currency && !isCurrency(currency)) return { error: "That currency code is not recognised (use e.g. USD, EUR, GBP, INR)." };
  const [c] = await sql()`insert into iv_clients (workspace_id, name, email, address, currency)
    values (${ws}, ${name}, ${email}, ${clean(input.address, 300)}, ${currency}) returning id`;
  return { id: c.id as string };
}

/** Loads invoices with their lines and payments and works out totals and status in code (tested in money.ts). */
async function load(ws: string, where: { id?: string; token?: string; kind?: Kind } = {}): Promise<Invoice[]> {
  const db = sql();
  const settings = await getSettings(ws);
  const invs = await db`select i.id, i.number, i.client_id, c.name as client_name, c.email as client_email, c.address as client_address,
      to_char(i.issue_date, 'YYYY-MM-DD') as issue_date, to_char(i.due_date, 'YYYY-MM-DD') as due_date, i.base, i.notes, i.token, i.sent_at, i.viewed_at,
      to_char(i.created_at at time zone 'UTC', 'YYYY-MM-DD') as created_on, to_char(i.sent_at at time zone 'UTC', 'YYYY-MM-DD') as sent_on,
      to_char(i.viewed_at at time zone 'UTC', 'YYYY-MM-DD') as viewed_on,
      i.kind, i.related_id, r.kind as related_kind, r.number as related_number, i.accepted_at, i.declined_at, i.schedule_id, i.currency
    from iv_invoices i left join iv_clients c on c.id = i.client_id left join iv_invoices r on r.id = i.related_id
    where i.workspace_id = ${ws} and (${where.kind ?? null}::text is null or i.kind = ${where.kind ?? null}) and (${where.id ?? null}::uuid is null or i.id = ${where.id ?? null}) and (${where.token ?? null}::text is null or i.token = ${where.token ?? null})
    order by i.number desc`;
  if (!invs.length) return [];
  const ids = invs.map((i) => i.id as string);
  const lines = await db`select id, invoice_id, description, qty::float as qty, unit_cents, tax_rate::float as tax_rate
    from iv_lines where invoice_id = any(${ids}::uuid[]) order by position`;
  const pays = await db`select id, invoice_id, amount_cents, to_char(paid_on, 'YYYY-MM-DD') as paid_on, method
    from iv_payments where invoice_id = any(${ids}::uuid[]) order by paid_on`;
  // Issued credit notes reduce what an invoice still owes.
  const credits = await db`select c.id, c.related_id, c.number, to_char(c.sent_at at time zone 'UTC', 'YYYY-MM-DD') as sent_on
    from iv_invoices c where c.workspace_id = ${ws} and c.kind = 'credit' and c.base = 'sent' and c.related_id = any(${ids}::uuid[]) order by c.number`;
  const creditLines = credits.length ? await db`select invoice_id, description, qty::float as qty, unit_cents, tax_rate::float as tax_rate
    from iv_lines where invoice_id = any(${credits.map((c) => c.id as string)}::uuid[])` : [];
  const t = today();
  return invs.map((i) => {
    const ls = lines.filter((l) => l.invoice_id === i.id) as unknown as Invoice["lines"];
    const ps = pays.filter((p) => p.invoice_id === i.id) as unknown as Invoice["payments"];
    const tot = totals(ls);
    const paid = ps.reduce((a, p) => a + p.amount_cents, 0);
    const kind = i.kind as Kind;
    const cr = credits.filter((c) => c.related_id === i.id).map((c) => ({
      id: c.id as string, label: labelFor(settings, "credit", c.number as number), on: c.sent_on as string,
      total: totals(creditLines.filter((l) => l.invoice_id === c.id) as unknown as Line[]).total,
    }));
    const credited = cr.reduce((a, c) => a + c.total, 0);
    const base = i.base as "draft" | "sent" | "void";
    return {
      ...(i as unknown as Invoice),
      kind,
      // Rows written without a currency (older code paths, demo data) use the business currency.
      currency: (i.currency as string) || settings.currency,
      label: labelFor(settings, kind, i.number as number),
      related_label: i.related_kind ? labelFor(settings, i.related_kind as Kind, i.related_number as number) : null,
      lines: ls, payments: ps, totals: tot, paid, credits: cr, credited,
      balance: kind === "invoice" ? Math.max(0, tot.total - paid - credited) : 0,
      status: kind === "estimate"
        ? estimateStatus({ base, accepted: !!i.accepted_at, declined: !!i.declined_at, converted: !!i.related_id && i.related_kind === "invoice", valid_until: i.due_date as string }, t)
        : kind === "credit" ? creditStatus(base)
        : statusOf({ base, total: tot.total, paid: paid + credited, due_date: i.due_date as string }, t),
    };
  });
}

export const listInvoices = (ws: string) => load(ws, { kind: "invoice" });
export const listDocs = (ws: string, kind: Kind) => load(ws, { kind });
export async function getInvoice(ws: string, id: string) {
  if (!isUuid(id)) return null;
  return (await load(ws, { id }))[0] ?? null;
}

export async function createDraft(ws: string, clientId?: string, kind: Kind = "invoice", relatedId: string | null = null) {
  const s = await getSettings(ws);
  const issue = today();
  // Estimates are valid for 30 days; a credit note has no due date of its own.
  const due = kind === "estimate" ? addDays(issue, 30) : kind === "credit" ? issue : addDays(issue, s.terms_days);
  return sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`iv:${ws}:${kind}`}))`;
    const [n] = await tx`select coalesce(max(number), 0) + 1 as next from iv_invoices where workspace_id = ${ws} and kind = ${kind}`;
    let client: string | null = null;
    // Currency: the credited invoice's, else the client's, else the business default.
    let currency = s.currency;
    if (clientId && isUuid(clientId)) {
      const [c] = await tx`select id, currency from iv_clients where id = ${clientId} and workspace_id = ${ws}`;
      client = (c?.id as string) ?? null;
      if (c?.currency) currency = c.currency as string;
    }
    if (relatedId && isUuid(relatedId)) {
      const [r] = await tx`select currency from iv_invoices where id = ${relatedId} and workspace_id = ${ws}`;
      if (r?.currency) currency = r.currency as string;
    }
    const [inv] = await tx`insert into iv_invoices (workspace_id, kind, number, client_id, issue_date, due_date, token, related_id, currency)
      values (${ws}, ${kind}, ${n.next}, ${client}, ${issue}, ${due}, ${newToken()}, ${relatedId}, ${currency}) returning id`;
    await tx`insert into iv_lines (invoice_id, workspace_id, position, description, qty, unit_cents, tax_rate)
      values (${inv.id}, ${ws}, 0, 'Services', 1, 0, ${s.default_tax})`;
    return inv.id as string;
  });
}

export type DraftInput = { clientId: string; issue: string; due: string; notes: string; currency?: string; lines: { description: string; qty: number; unit: string; tax: number }[] };

export async function saveDraft(ws: string, id: string, input: DraftInput) {
  const inv = await getInvoice(ws, id);
  if (!inv) return { error: "Invoice not found." };
  if (inv.base !== "draft") return { error: `A sent ${inv.kind === "credit" ? "credit note" : inv.kind} cannot be edited. Void it and make a new one, or duplicate it.` };
  if (!isDate(input.issue) || !isDate(input.due)) return { error: "Please enter valid dates." };
  if (input.due < input.issue) return { error: "The due date cannot be before the issue date." };
  const currency = (input.currency ?? inv.currency).trim().toUpperCase();
  if (!isCurrency(currency)) return { error: "That currency code is not recognised (use e.g. USD, EUR, GBP, INR)." };
  if (inv.kind === "credit" && currency !== inv.currency) return { error: "A credit note keeps the currency of the invoice it credits." };
  if (!Array.isArray(input.lines) || input.lines.length === 0) return { error: "Add at least one line." };
  if (input.lines.length > 100) return { error: "Invoices can have up to 100 lines." };
  const lines: Line[] = [];
  for (const [i, l] of input.lines.entries()) {
    const description = clean(String(l.description ?? ""), 300);
    const qty = Number(l.qty);
    const unit = parseMoney(String(l.unit ?? ""));
    const tax = Number(l.tax);
    if (!description) return { error: `Line ${i + 1}: please describe the work.` };
    if (!Number.isFinite(qty) || qty <= 0 || qty > 100000 || Math.round(qty * 100) !== qty * 100) return { error: `Line ${i + 1}: quantity must be above 0 with at most 2 decimals.` };
    if (unit === null) return { error: `Line ${i + 1}: price must be a number like 120 or 99.50.` };
    if (!Number.isFinite(tax) || tax < 0 || tax > 100) return { error: `Line ${i + 1}: tax must be 0–100%.` };
    lines.push({ description, qty, unit_cents: unit, tax_rate: tax });
  }
  let client: string | null = null;
  if (input.clientId) {
    if (!isUuid(input.clientId)) return { error: "Client not found." };
    const [c] = await sql()`select id from iv_clients where id = ${input.clientId} and workspace_id = ${ws}`;
    if (!c) return { error: "Client not found." };
    client = c.id as string;
  }
  await sql().begin(async (tx) => {
    await tx`update iv_invoices set client_id = ${client}, issue_date = ${input.issue}, due_date = ${input.due}, notes = ${clean(input.notes ?? "", 1000)},
      currency = ${currency} where id = ${id} and workspace_id = ${ws}`;
    await tx`delete from iv_lines where invoice_id = ${id}`;
    for (const [p, l] of lines.entries()) {
      await tx`insert into iv_lines (invoice_id, workspace_id, position, description, qty, unit_cents, tax_rate)
        values (${id}, ${ws}, ${p}, ${l.description}, ${l.qty}, ${l.unit_cents}, ${l.tax_rate})`;
    }
  });
  return { ok: true as const };
}

export async function markSent(ws: string, id: string) {
  const inv = await getInvoice(ws, id);
  if (!inv) return { error: "Invoice not found." };
  if (inv.base !== "draft") return { error: "This was already sent." };
  if (!inv.client_id) return { error: "Choose a client before sending." };
  if (inv.totals.total <= 0) return { error: `The ${inv.kind === "credit" ? "credit note" : inv.kind} total must be more than zero.` };
  if (inv.kind === "credit") {
    const target = inv.related_id ? await getInvoice(ws, inv.related_id) : null;
    if (!target || target.kind !== "invoice" || target.base !== "sent") return { error: "This credit note is not linked to a sent invoice." };
    const check = creditCheck(inv.totals.total, { total: target.totals.total, paid: target.paid, credited: target.credited });
    if ("error" in check) return check;
  }
  await sql()`update iv_invoices set base = 'sent', sent_at = now() where id = ${id} and workspace_id = ${ws}`;
  return { ok: true as const };
}

export async function voidInvoice(ws: string, id: string) {
  const inv = await getInvoice(ws, id);
  if (!inv) return { error: "Invoice not found." };
  if (inv.paid > 0) return { error: "Remove the payments before voiding a paid invoice." };
  await sql()`update iv_invoices set base = 'void' where id = ${id} and workspace_id = ${ws}`;
  return { ok: true as const };
}

export async function deleteDraft(ws: string, id: string) {
  const inv = await getInvoice(ws, id);
  if (!inv || inv.base !== "draft") return { error: "Only drafts can be deleted." };
  await sql()`delete from iv_invoices where id = ${id} and workspace_id = ${ws}`;
  return { ok: true as const };
}

export async function duplicate(ws: string, id: string) {
  const inv = await getInvoice(ws, id);
  if (!inv) return { error: "Invoice not found." };
  if (inv.kind === "credit") return { error: "Credit notes cannot be duplicated. Make a new one from the invoice." };
  const newId = await createDraft(ws, inv.client_id ?? undefined, inv.kind);
  const d = (await getInvoice(ws, newId))!;
  await saveDraft(ws, newId, {
    clientId: inv.client_id ?? "", issue: d.issue_date, due: d.due_date, notes: inv.notes, currency: inv.currency,
    lines: inv.lines.map((l) => ({ description: l.description, qty: l.qty, unit: (l.unit_cents / 100).toFixed(2), tax: l.tax_rate })),
  });
  return { id: newId };
}

export async function addPayment(ws: string, id: string, input: { amount: string; date: string; method: string }) {
  const inv = await getInvoice(ws, id);
  if (!inv) return { error: "Invoice not found." };
  if (inv.base !== "sent" || inv.kind !== "invoice") return { error: "Payments can only be recorded on sent invoices." };
  const amount = parseMoney(input.amount);
  if (!amount) return { error: "Enter an amount like 250 or 99.50." };
  if (amount > inv.balance) return { error: `That is more than the ${money(inv.balance, inv.currency)} still owed.` };
  if (!isDate(input.date)) return { error: "Please enter the payment date." };
  if (input.date > today()) return { error: "The payment date cannot be in the future." };
  await sql()`insert into iv_payments (invoice_id, workspace_id, amount_cents, paid_on, method)
    values (${id}, ${ws}, ${amount}, ${input.date}, ${clean(input.method, 40) || "Bank transfer"})`;
  return { ok: true as const };
}

export async function deletePayment(ws: string, paymentId: string) {
  if (!isUuid(paymentId)) return;
  await sql()`delete from iv_payments where id = ${paymentId} and workspace_id = ${ws}`;
}

// ---------- Public link ----------

export async function invoiceByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const [r] = await sql()`select workspace_id from iv_invoices where token = ${token} and base <> 'draft'`;
  if (!r) return null;
  const ws = r.workspace_id as string;
  const inv = (await load(ws, { token }))[0];
  if (!inv) return null;
  if (!inv.viewed_at) {
    const opened = await sql()`update iv_invoices set viewed_at = now() where token = ${token} and viewed_at is null returning id`;
    if (opened.length) {
      await sql()`insert into iv_activity (workspace_id, invoice_id, client_id, kind, text, user_name)
        values (${ws}, ${inv.id}, ${inv.client_id}, 'viewed', ${`${inv.client_name ?? "The client"} opened ${inv.label}`}, 'Client')`;
      await notify("invoiceflow", ws, { to: "all", kind: "invoice_viewed", href: `/app/invoices/${inv.id}`, body: `${inv.client_name ?? "The client"} opened ${inv.label}.` });
    }
  }
  return { inv, settings: await getSettings(ws) };
}

// ---------- Expenses ----------

export const CATEGORIES = ["Software", "Rent", "Travel", "Meals", "Equipment", "Training", "Professional fees", "Other"];

export async function listExpenses(ws: string) {
  const rows = await sql()`select id, to_char(spent_on, 'YYYY-MM-DD') as spent_on, vendor, category, amount_cents, note
    from iv_expenses where workspace_id = ${ws} order by spent_on desc, created_at desc`;
  return rows as unknown as { id: string; spent_on: string; vendor: string; category: string; amount_cents: number; note: string }[];
}

export async function addExpense(ws: string, input: { date: string; vendor: string; category: string; amount: string; note: string }) {
  const amount = parseMoney(input.amount);
  if (!amount) return { error: "Enter an amount like 45 or 12.99." };
  if (!isDate(input.date)) return { error: "Please enter the date." };
  const vendor = clean(input.vendor, 80);
  if (!vendor) return { error: "Who did you pay?" };
  const category = CATEGORIES.includes(input.category) ? input.category : "Other";
  await sql()`insert into iv_expenses (workspace_id, spent_on, vendor, category, amount_cents, note)
    values (${ws}, ${input.date}, ${vendor}, ${category}, ${amount}, ${clean(input.note, 200)})`;
  return { ok: true as const };
}

export async function deleteExpense(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from iv_expenses where id = ${id} and workspace_id = ${ws}`;
}

// ---------- Dashboard ----------

export async function dashboard(ws: string) {
  const [all, expenses, s] = await Promise.all([listInvoices(ws), listExpenses(ws), getSettings(ws)]);
  const t = today();
  // Headline numbers are in the business currency (expenses are kept in it too); other currencies are listed, not converted.
  const invs = all.filter((i) => i.currency === s.currency);
  const elsewhere = all.filter((i) => i.currency !== s.currency && ["sent", "partial", "overdue"].includes(i.status));
  const otherOutstanding = sumByCurrency(elsewhere.map((i) => ({ currency: i.currency, amount: i.balance }))).list;
  const open = invs.filter((i) => ["sent", "partial", "overdue"].includes(i.status));
  const overdue = invs.filter((i) => i.status === "overdue");
  const daysLate = (i: Invoice) => Math.round((Date.parse(t) - Date.parse(i.due_date)) / 86400_000);
  const aging = [
    { label: "Not due yet", amount: open.filter((i) => i.status !== "overdue").reduce((a, i) => a + i.balance, 0) },
    { label: "1–30 days late", amount: overdue.filter((i) => daysLate(i) <= 30).reduce((a, i) => a + i.balance, 0) },
    { label: "31–60 days late", amount: overdue.filter((i) => daysLate(i) > 30 && daysLate(i) <= 60).reduce((a, i) => a + i.balance, 0) },
    { label: "60+ days late", amount: overdue.filter((i) => daysLate(i) > 60).reduce((a, i) => a + i.balance, 0) },
  ];
  const months = Array.from({ length: 6 }, (_, k) => {
    const d = new Date(`${t.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - (5 - k));
    return d.toISOString().slice(0, 7);
  });
  const income = months.map((m) => invs.flatMap((i) => i.payments).filter((p) => p.paid_on.startsWith(m)).reduce((a, p) => a + p.amount_cents, 0));
  const spent = months.map((m) => expenses.filter((e) => e.spent_on.startsWith(m)).reduce((a, e) => a + e.amount_cents, 0));
  const since = addDays(t, -30);
  const byClient = new Map<string, number>();
  for (const i of invs) for (const p of i.payments) if (i.client_name) byClient.set(i.client_name, (byClient.get(i.client_name) ?? 0) + p.amount_cents);
  return {
    outstanding: open.reduce((a, i) => a + i.balance, 0),
    overdueAmount: overdue.reduce((a, i) => a + i.balance, 0),
    overdueCount: overdue.length,
    paid30: invs.flatMap((i) => i.payments).filter((p) => p.paid_on >= since).reduce((a, p) => a + p.amount_cents, 0),
    spent30: expenses.filter((e) => e.spent_on >= since).reduce((a, e) => a + e.amount_cents, 0),
    aging, months, income, spent,
    topClients: [...byClient].sort((a, b) => b[1] - a[1]).slice(0, 4),
    attention: all.filter((i) => i.status === "overdue").sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 5),
    drafts: all.filter((i) => i.status === "draft").length,
    otherOutstanding,
  };
}

// ---------- PDF ----------

const fmtDate = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export function invoicePdf(inv: Invoice, s: Settings): Uint8Array {
  const p = new PdfPage();
  const m = (c: number) => money(c, inv.currency);
  const accent = "#4f46e5";
  p.rect(0, 0, p.width, 8, accent);
  p.text(s.business_name, 50, 62, { size: 18, bold: true });
  p.wrap([s.address, s.email, s.tax_id && `Tax ID: ${s.tax_id}`].filter(Boolean).join("\n"), 50, 82, 230, { size: 9, color: "#5b6175" });
  p.text(KIND_TITLE[inv.kind], 545, 62, { size: 22, bold: true, color: accent, align: "right" });
  p.text(inv.label, 545, 82, { size: 11, bold: true, align: "right" });
  const status = inv.status === "paid" ? "PAID" : inv.status === "void" ? "VOID" : inv.status === "draft" ? "DRAFT" : inv.status === "accepted" ? "ACCEPTED" : inv.status === "expired" ? "EXPIRED" : "";
  if (status) p.text(status, 545, 100, { size: 11, bold: true, color: inv.status === "paid" ? "#0f7a43" : "#b42318", align: "right" });

  p.text("BILL TO", 50, 172, { size: 8, bold: true, color: "#8a92a6" });
  p.text(inv.client_name ?? "-", 50, 188, { size: 11, bold: true });
  p.wrap([inv.client_address, inv.client_email].filter(Boolean).join("\n"), 50, 204, 230, { size: 9, color: "#5b6175" });
  const meta: [string, string][] = inv.kind === "estimate" ? [["Issue date", fmtDate(inv.issue_date)], ["Valid until", fmtDate(inv.due_date)], ["Total", m(inv.totals.total)]]
    : inv.kind === "credit" ? [["Issue date", fmtDate(inv.issue_date)], ["Credits invoice", inv.related_label ?? "-"], ["Credit total", m(inv.totals.total)]]
    : [["Issue date", fmtDate(inv.issue_date)], ["Due date", fmtDate(inv.due_date)], ["Amount due", m(inv.balance)]];
  meta.forEach(([k, v], i) => {
    p.text(k, 400, 172 + i * 18, { size: 9, color: "#8a92a6" });
    p.text(v, 545, 172 + i * 18, { size: 10, bold: i === 2, align: "right" });
  });

  let y = 280;
  p.rect(50, y - 14, 495, 22, "#f1f3f8");
  p.text("Description", 60, y, { size: 9, bold: true, color: "#5b6175" });
  p.text("Qty", 350, y, { size: 9, bold: true, color: "#5b6175", align: "right" });
  p.text("Price", 420, y, { size: 9, bold: true, color: "#5b6175", align: "right" });
  p.text("Tax", 465, y, { size: 9, bold: true, color: "#5b6175", align: "right" });
  p.text("Amount", 535, y, { size: 9, bold: true, color: "#5b6175", align: "right" });
  y += 24;
  for (const l of inv.lines) {
    const used = p.wrap(l.description, 60, y, 250, { size: 10 });
    p.text(String(l.qty), 350, y, { size: 10, align: "right" });
    p.text(m(l.unit_cents), 420, y, { size: 10, align: "right" });
    p.text(`${l.tax_rate}%`, 465, y, { size: 10, align: "right", color: "#5b6175" });
    p.text(m(Math.round(l.qty * l.unit_cents)), 535, y, { size: 10, align: "right" });
    y += used * 14 + 8;
    p.line(50, y - 6, 545);
    if (y > 640) break; // one page is plenty for a demo invoice
  }
  y += 10;
  const row = (k: string, v: string, bold = false) => {
    p.text(k, 400, y, { size: 10, bold, color: bold ? "#1f2330" : "#5b6175" });
    p.text(v, 535, y, { size: bold ? 12 : 10, bold, align: "right" });
    y += bold ? 22 : 16;
  };
  row("Subtotal", m(inv.totals.subtotal));
  for (const r of inv.totals.byRate) row(`Tax ${r.rate}%`, m(r.tax));
  p.line(400, y - 8, 545, "#1f2330", 1);
  y += 4;
  row("Total", m(inv.totals.total), true);
  if (inv.paid) row("Paid", `-${m(inv.paid)}`);
  for (const c of inv.credits) row(`Credit ${c.label}`, `-${m(c.total)}`);
  if (inv.paid || inv.credited) row("Balance due", m(inv.balance), true);

  let fy = Math.max(y + 24, 640);
  if (s.payment_details && inv.kind === "invoice") {
    p.text("HOW TO PAY", 50, fy, { size: 8, bold: true, color: "#8a92a6" });
    fy += 16 + (p.wrap(s.payment_details, 50, fy + 14, 300, { size: 9 }) - 1) * 12.6 + 10;
  }
  if (inv.notes) p.wrap(inv.notes, 50, fy + 14, 495, { size: 9, color: "#5b6175" });
  p.text(`${s.business_name} · ${inv.label}`, 297, 815, { size: 8, color: "#8a92a6", align: "center" });
  return buildPdf([p], `${inv.label} ${s.business_name}`);
}
