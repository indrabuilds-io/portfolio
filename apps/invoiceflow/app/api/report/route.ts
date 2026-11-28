import { auth } from "@/lib/auth.ts";
import { reportData } from "@/lib/g12b.ts";
import { csvRows, outstandingSummary, plainMoney, validRange } from "@/lib/g12b-rules.ts";
import { today } from "@/lib/invoices.ts";

/** G12b: report downloads as CSV (signed-in workspace only). Amounts are plain numbers with their currency in a column. */
export async function GET(req: Request) {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const u = new URL(req.url).searchParams;
  const t = today();
  const { from, to } = validRange(u.get("from") ?? undefined, u.get("to") ?? undefined, t);
  const kind = u.get("kind") ?? "invoices";
  const d = await reportData(s.workspaceId, from, to);
  let rows: (string | number)[][];
  if (kind === "payments") {
    rows = [["Date", "Invoice", "Client", "Method", "Amount", "Currency"], ...d.payments.map((p) => [p.date, p.label, p.client ?? "", p.method, plainMoney(p.amount), p.currency])];
  } else if (kind === "expenses") {
    rows = [["Date", "Vendor", "Category", "Amount", "Currency", "Note"], ...d.expenses.map((e) => [e.spent_on, e.vendor, e.category, plainMoney(e.amount_cents), d.currency, e.note])];
  } else if (kind === "outstanding") {
    const asOf = to > t ? t : to;
    const o = outstandingSummary(d.invoices, asOf);
    rows = [["As of", "Currency", "Client", "Owed"], ...o.byCurrency.flatMap((c) => c.clients.map(([n, a]) => [asOf, c.currency, n, plainMoney(a)]))];
  } else {
    const list = d.invoices.filter((i) => i.kind === "invoice" && !["draft", "void"].includes(i.status) && i.issue_date >= from && i.issue_date <= to);
    rows = [["Invoice", "Client", "Issued", "Due", "Status", "Total", "Paid", "Owed", "Currency"],
      ...list.map((i) => [i.label, i.client ?? "", i.issue_date, i.due_date, i.status, plainMoney(i.total), plainMoney(i.paid), plainMoney(i.balance), i.currency])];
  }
  const name = `invoiceflow-${["payments", "expenses", "outstanding"].includes(kind) ? kind : "invoices"}-${from}-to-${to}.csv`;
  return new Response(`﻿${csvRows(rows)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    },
  });
}
