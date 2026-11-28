import "server-only";
import { sql } from "@p10/core/db.ts";
import { listSchedules } from "./documents-data.ts";
import { reminderQueue } from "./tracker-data.ts";

/** U5 dashboard data (UI/UX plan part 6, InvoiceFlow): recent payments, reminders ready to send, next recurring drafts. */
export async function overview(ws: string, businessCurrency: string) {
  const payments = await sql()`select p.id, p.amount_cents, to_char(p.paid_on, 'YYYY-MM-DD') as paid_on, i.id as invoice_id, i.number, i.currency, c.name as client
    from iv_payments p join iv_invoices i on i.id = p.invoice_id left join iv_clients c on c.id = i.client_id
    where p.workspace_id = ${ws} order by p.paid_on desc, p.created_at desc limit 4`;
  const [queue, schedules] = await Promise.all([reminderQueue(ws), listSchedules(ws)]);
  const next = schedules.filter((x) => x.active).sort((a, b) => a.next_on.localeCompare(b.next_on)).slice(0, 2);
  return {
    payments: payments.map((p) => ({ id: p.id as string, amount: p.amount_cents as number, on: p.paid_on as string, invoiceId: p.invoice_id as string,
      currency: (p.currency as string) || businessCurrency, client: (p.client as string | null) ?? "No client" })),
    ready: queue.ready.length,
    readyTop: queue.ready.slice(0, 2).map((r) => ({ label: r.inv.label, client: r.inv.client_name, step: r.step.label })),
    next: next.map((x) => ({ id: x.id, every: x.every_months, on: x.next_on })),
  };
}
