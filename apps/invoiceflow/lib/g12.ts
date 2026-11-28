import "server-only";
import { sql } from "@p10/core/db.ts";
import { checkSplit, isCurrency, parseMoney } from "./money.ts";
import { createDraft, getInvoice, isUuid, listInvoices, saveDraft, today } from "./invoices.ts";

/**
 * G12a: invoice templates and one payment split across several invoices.
 * Rule: inside sql().begin(tx => …) only `tx` is used (the dev pool has one connection).
 */

const clean = (s: string, max: number) => s.replace(/\u0000/g, "").trim().slice(0, max);
type TplLine = { description: string; qty: number; unit_cents: number; tax_rate: number };
export type Template = { id: string; name: string; notes: string; lines: TplLine[]; created_at: Date };

export async function listTemplates(ws: string) {
  return (await sql()`select id, name, notes, lines, created_at from iv_templates where workspace_id = ${ws} order by name`) as unknown as Template[];
}

/** Saves an invoice's lines and notes (not its client, dates or currency) under a name. */
export async function saveTemplate(ws: string, invoiceId: string, name: string) {
  const inv = await getInvoice(ws, invoiceId);
  if (!inv) return { error: "Invoice not found." };
  const n = clean(name, 60);
  if (!n) return { error: "Give the template a name." };
  const [{ c }] = await sql()`select count(*)::int as c from iv_templates where workspace_id = ${ws}`;
  if (c >= 30) return { error: "You can keep up to 30 templates. Delete one first." };
  const [dup] = await sql()`select 1 from iv_templates where workspace_id = ${ws} and lower(name) = lower(${n})`;
  if (dup) return { error: `A template called “${n}” already exists.` };
  const lines: TplLine[] = inv.lines.map((l) => ({ description: l.description, qty: l.qty, unit_cents: l.unit_cents, tax_rate: l.tax_rate }));
  await sql()`insert into iv_templates (workspace_id, name, notes, lines) values (${ws}, ${n}, ${inv.notes}, ${sql().json(lines)})`;
  return { ok: true as const };
}

/** A new draft for a client from a template: the client's currency and the usual dates apply. */
export async function draftFromTemplate(ws: string, templateId: string, clientId: string) {
  if (!isUuid(templateId)) return { error: "Template not found." };
  const [t] = await sql()`select name, notes, lines from iv_templates where id = ${templateId} and workspace_id = ${ws}`;
  if (!t) return { error: "Template not found." };
  const id = await createDraft(ws, clientId || undefined, "invoice");
  const d = (await getInvoice(ws, id))!;
  const lines = (t.lines as TplLine[]).map((l) => ({ description: l.description, qty: l.qty, unit: (l.unit_cents / 100).toFixed(2), tax: l.tax_rate }));
  const r = await saveDraft(ws, id, { clientId: d.client_id ?? "", issue: d.issue_date, due: d.due_date, notes: t.notes as string, currency: d.currency, lines });
  if ("error" in r) return r;
  return { id };
}

export async function deleteTemplate(ws: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from iv_templates where id = ${id} and workspace_id = ${ws}`;
}

// ---------- One payment, several invoices ----------

/** A client's invoices that can take a payment, in one currency. */
export async function openForClient(ws: string, clientId: string, currency: string) {
  return (await listInvoices(ws)).filter((i) => i.client_id === clientId && i.currency === currency && i.base === "sent" && i.balance > 0);
}

/**
 * Records one receipt (e.g. a single bank transfer) and one payment line per invoice it covers.
 * Balances are re-read inside the transaction, so a payment recorded meanwhile cannot be counted twice.
 */
export async function recordReceipt(ws: string, user: string, input: { clientId: string; currency: string; amount: string; date: string; method: string; parts: { id: string; amount: string }[] }) {
  if (!isUuid(input.clientId)) return { error: "Client not found." };
  if (!isCurrency(input.currency)) return { error: "Choose the payment's currency." };
  const amount = parseMoney(input.amount);
  if (!amount) return { error: "Enter the amount received, like 1200 or 99.50." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(Date.parse(input.date))) return { error: "Please enter the payment date." };
  if (input.date > today()) return { error: "The payment date cannot be in the future." };
  const parts: { id: string; amount: number }[] = [];
  for (const p of input.parts) {
    if (!p.amount.trim()) continue;
    const a = parseMoney(p.amount);
    if (a === null) return { error: "Each part must be an amount like 250 or 99.50." };
    if (a > 0) parts.push({ id: p.id, amount: a });
  }
  // Balances come from the shared loader (same maths as everywhere else), read before the transaction:
  // the dev database has one connection, so nothing outside `tx` may run inside it.
  const open = await openForClient(ws, input.clientId, input.currency);
  const err = checkSplit(amount, parts, new Map(open.map((i) => [i.id, i.balance])));
  if (err) return { error: err };
  const paidBefore = new Map(open.map((i) => [i.id, i.paid]));
  return sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`iv:pay:${ws}`}))`;
    // If a payment landed on one of these invoices since the balances were read, stop instead of overpaying.
    const now = await tx`select invoice_id, coalesce(sum(amount_cents), 0)::int as paid from iv_payments
      where invoice_id = any(${parts.map((p) => p.id)}::uuid[]) group by invoice_id`;
    if (parts.some((p) => ((now.find((r) => r.invoice_id === p.id)?.paid as number | undefined) ?? 0) !== paidBefore.get(p.id))) {
      return { error: "A payment was just recorded on one of these invoices. Please check the amounts again." };
    }
    const [r] = await tx`insert into iv_receipts (workspace_id, client_id, currency, amount_cents, paid_on, method, user_name)
      values (${ws}, ${input.clientId}, ${input.currency}, ${amount}, ${input.date}, ${clean(input.method, 40) || "Bank transfer"}, ${user}) returning id`;
    for (const p of parts) {
      await tx`insert into iv_payments (invoice_id, workspace_id, amount_cents, paid_on, method, receipt_id)
        values (${p.id}, ${ws}, ${p.amount}, ${input.date}, ${clean(input.method, 40) || "Bank transfer"}, ${r!.id})`;
    }
    return { ok: true as const, count: parts.length };
  });
}
