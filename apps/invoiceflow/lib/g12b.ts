import "server-only";
import { sql } from "@p10/core/db.ts";
import { isCurrency } from "./money.ts";
import { getInvoice, getSettings, isUuid, listExpenses, listInvoices, today } from "./invoices.ts";
import { parseBankCsv, suggestMatches, type OpenCandidate, type PayCandidate } from "./g12b-rules.ts";

/**
 * G12b server side: bank statement matching and date-range reports.
 * Rule: inside sql().begin(tx => …) only `tx` is used (the dev pool has one connection).
 */

const MAX_BYTES = 1024 * 1024;

/** Imports money coming in from a bank CSV. The same line (date, amount, text, currency) is never added twice. */
export async function importStatement(ws: string, user: string, input: { name: string; text: string; currency: string; order: string }) {
  if (!input.text.trim()) return { error: "Choose a CSV file exported from your bank." };
  if (input.text.length > MAX_BYTES) return { error: "Statements can be up to 1 MB." };
  const currency = input.currency.trim().toUpperCase();
  if (!isCurrency(currency)) return { error: "Choose the account's currency." };
  const parsed = parseBankCsv(input.text, input.order === "mdy" ? "mdy" : "dmy");
  if ("error" in parsed) return parsed;
  return sql().begin(async (tx) => {
    const [imp] = await tx`insert into iv_bank_imports (workspace_id, file_name, currency, added, duplicates, skipped, user_name)
      values (${ws}, ${input.name.slice(0, 120) || "statement.csv"}, ${currency}, 0, 0, ${parsed.skipped}, ${user}) returning id`;
    let added = 0;
    for (const l of parsed.lines) {
      const r = await tx`insert into iv_bank_lines (workspace_id, import_id, booked_on, description, amount_cents, currency)
        values (${ws}, ${imp!.id}, ${l.date}, ${l.description}, ${l.amount}, ${currency}) on conflict do nothing returning id`;
      added += r.length;
    }
    await tx`update iv_bank_imports set added = ${added}, duplicates = ${parsed.lines.length - added} where id = ${imp!.id}`;
    return { ok: true as const, added, duplicates: parsed.lines.length - added, skipped: parsed.skipped };
  });
}

export type BankRow = {
  id: string; booked_on: string; description: string; amount_cents: number; currency: string; status: "open" | "matched" | "ignored";
  payment_id: string | null; decided_by: string; invoice_id: string | null; invoice_label: string | null;
};

/** Statement lines with match suggestions for the open ones. */
export async function bankLines(ws: string, status: string) {
  const rows = (await sql()`select b.id, to_char(b.booked_on, 'YYYY-MM-DD') as booked_on, b.description, b.amount_cents, b.currency, b.status,
      b.payment_id, b.decided_by, p.invoice_id
    from iv_bank_lines b left join iv_payments p on p.id = b.payment_id
    where b.workspace_id = ${ws} and (${status} = 'all' or b.status = ${status})
    order by b.booked_on desc, b.amount_cents desc limit 300`) as unknown as Omit<BankRow, "invoice_label">[];
  const invs = await listInvoices(ws);
  const byId = new Map(invs.map((i) => [i.id, i]));
  const matched = new Set((await sql()`select payment_id from iv_bank_lines where workspace_id = ${ws} and payment_id is not null`).map((r) => r.payment_id as string));
  const pays: (PayCandidate & { currency: string })[] = invs.flatMap((i) => i.payments.map((p) => ({
    id: p.id, invoice_id: i.id, label: i.label, client: i.client_name, amount: p.amount_cents, paid_on: p.paid_on, matched: matched.has(p.id), currency: i.currency,
  })));
  const open: (OpenCandidate & { currency: string })[] = invs.filter((i) => i.kind === "invoice" && i.base === "sent" && i.balance > 0)
    .map((i) => ({ id: i.id, label: i.label, number: i.number, client: i.client_name, balance: i.balance, currency: i.currency }));
  return rows.map((r) => ({
    ...r,
    invoice_label: r.invoice_id ? byId.get(r.invoice_id)?.label ?? null : null,
    suggestions: r.status === "open" ? suggestMatches({ date: r.booked_on, description: r.description, amount: r.amount_cents },
      pays.filter((p) => p.currency === r.currency), open.filter((o) => o.currency === r.currency)) : [],
  }));
}

export async function bankCounts(ws: string) {
  const rows = await sql()`select status, count(*)::int as n from iv_bank_lines where workspace_id = ${ws} group by status`;
  const n = (s: string) => (rows.find((r) => r.status === s)?.n as number | undefined) ?? 0;
  return { open: n("open"), matched: n("matched"), ignored: n("ignored") };
}

async function lineOf(ws: string, id: string) {
  if (!isUuid(id)) return null;
  const [l] = await sql()`select id, to_char(booked_on, 'YYYY-MM-DD') as booked_on, amount_cents, currency, status from iv_bank_lines where id = ${id} and workspace_id = ${ws}`;
  return (l ?? null) as { id: string; booked_on: string; amount_cents: number; currency: string; status: string } | null;
}

/** Links a statement line to a payment already recorded (same amount and currency, not linked elsewhere). */
export async function matchToPayment(ws: string, user: string, lineId: string, paymentId: string) {
  const l = await lineOf(ws, lineId);
  if (!l || l.status !== "open") return { error: "That statement line is not open." };
  if (!isUuid(paymentId)) return { error: "Payment not found." };
  const [p] = await sql()`select p.id, p.amount_cents, i.currency from iv_payments p join iv_invoices i on i.id = p.invoice_id
    where p.id = ${paymentId} and p.workspace_id = ${ws}`;
  if (!p) return { error: "Payment not found." };
  if (p.amount_cents !== l.amount_cents || ((p.currency as string) || (await getSettings(ws)).currency) !== l.currency) return { error: "The amounts or currencies differ, so these cannot be the same money." };
  const [taken] = await sql()`select 1 from iv_bank_lines where payment_id = ${paymentId}`;
  if (taken) return { error: "That payment is already matched to another statement line." };
  await sql()`update iv_bank_lines set status = 'matched', payment_id = ${paymentId}, decided_by = ${user}, decided_at = now() where id = ${l.id} and status = 'open'`;
  return { ok: true as const };
}

/** Records a new payment on an invoice from a statement line (its date and amount, up to what is owed) and links them. */
export async function recordFromLine(ws: string, user: string, lineId: string, invoiceId: string) {
  const l = await lineOf(ws, lineId);
  if (!l || l.status !== "open") return { error: "That statement line is not open." };
  const inv = await getInvoice(ws, invoiceId);
  if (!inv || inv.kind !== "invoice" || inv.base !== "sent") return { error: "Choose a sent invoice." };
  if (inv.currency !== l.currency) return { error: `That invoice is in ${inv.currency}; this money came in ${l.currency}.` };
  if (l.amount_cents > inv.balance) return { error: "The amount is more than that invoice still owes. Split it across invoices from the client page." };
  if (l.booked_on > today()) return { error: "The statement date is in the future." };
  return sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`iv:pay:${ws}`}))`;
    // Someone else decided this line meanwhile: stop before recording anything.
    const [fresh] = await tx`select status from iv_bank_lines where id = ${l.id} for update`;
    if (fresh?.status !== "open") return { error: "That statement line was just matched or ignored. Please look again." };
    const [still] = await tx`select coalesce(sum(amount_cents), 0)::int as paid from iv_payments where invoice_id = ${inv.id}`;
    if ((still!.paid as number) !== inv.paid) return { error: "A payment was just recorded on this invoice. Please look again." };
    const [p] = await tx`insert into iv_payments (invoice_id, workspace_id, amount_cents, paid_on, method)
      values (${inv.id}, ${ws}, ${l.amount_cents}, ${l.booked_on}, 'Bank transfer') returning id`;
    await tx`update iv_bank_lines set status = 'matched', payment_id = ${p!.id}, decided_by = ${user}, decided_at = now() where id = ${l.id}`;
    return { ok: true as const, label: inv.label };
  });
}

/** Ignore (not a client payment) or put back to open. Undoing a match keeps the payment; only the link goes. */
export async function setLineStatus(ws: string, user: string, lineId: string, to: "ignored" | "open") {
  const l = await lineOf(ws, lineId);
  if (!l) return { error: "Statement line not found." };
  await sql()`update iv_bank_lines set status = ${to}, payment_id = null, decided_by = ${to === "open" ? "" : user}, decided_at = ${to === "open" ? null : new Date()}
    where id = ${l.id} and workspace_id = ${ws}`;
  return { ok: true as const };
}

// ---------- Reports ----------

export async function reportData(ws: string, from: string, to: string) {
  const [invs, expenses, s] = await Promise.all([listInvoices(ws), listExpenses(ws), getSettings(ws)]);
  const shaped = invs.map((i) => ({ kind: i.kind, status: i.status, issue_date: i.issue_date, due_date: i.due_date, currency: i.currency,
    total: i.totals.total, balance: i.balance, client: i.client_name, label: i.label, paid: i.paid }));
  const payments = invs.flatMap((i) => i.payments.filter((p) => p.paid_on >= from && p.paid_on <= to)
    .map((p) => ({ date: p.paid_on, label: i.label, client: i.client_name, method: p.method, amount: p.amount_cents, currency: i.currency })))
    .sort((a, b) => a.date.localeCompare(b.date));
  const spent = expenses.filter((e) => e.spent_on >= from && e.spent_on <= to);
  return { invoices: shaped, payments, expenses: spent, currency: s.currency };
}
