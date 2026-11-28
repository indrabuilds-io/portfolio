import "server-only";
import { randomBytes } from "node:crypto";
import type { Sql } from "@p10/core/db.ts";
import { addDays } from "./money.ts";

export const newToken = () => randomBytes(18).toString("base64url");

const CLIENTS: [string, string, string][] = [
  ["Brightlabs Ltd", "accounts@brightlabs.io", "12 Market Street\nLondon EC1 4AB\nUnited Kingdom"],
  ["Verde Café", "marco@verdecafe.it", "Via Torino 21\n10121 Turin\nItaly"],
  ["Nordic Med AB", "finance@nordicmed.se", "Kungsgatan 8\n111 43 Stockholm\nSweden"],
  ["Peak Fitness", "noah@peakfit.com", "400 Pine Ave\nPortland, OR 97204\nUSA"],
];

// [client, days ago issued, terms, base, lines [desc, qty, unit $, tax%], paid share 0..1, paid days after issue]
type Inv = [number, number, number, "draft" | "sent" | "void", [string, number, number, number][], number, number];
const INVOICES: Inv[] = [
  [0, 150, 30, "sent", [["Website design, phase 1", 40, 95, 20], ["Stock photo licences", 6, 15, 20]], 1, 21],
  [1, 128, 14, "sent", [["Online menu design", 16, 85, 0], ["Hosting setup", 1, 120, 0]], 1, 10],
  [2, 110, 30, "sent", [["Patient app prototype", 60, 110, 0]], 1, 28],
  [0, 95, 30, "sent", [["Website build, phase 2", 55, 95, 20], ["Analytics setup", 1, 450, 20]], 1, 33],
  [3, 80, 14, "sent", [["Brand refresh", 1, 2400, 0], ["Social media kit", 1, 650, 0]], 1, 30], // Peak Fitness pays late
  [1, 62, 14, "sent", [["Monthly care plan", 1, 300, 0]], 1, 12],
  [2, 50, 30, "sent", [["Usability testing (5 sessions)", 5, 380, 0], ["Report", 1, 900, 0]], 1, 26],
  [0, 40, 30, "sent", [["Support retainer, 10 hours", 10, 95, 20]], 0.5, 20],
  [3, 35, 14, "sent", [["Landing page", 1, 1800, 0], ["Copywriting", 6, 75, 0]], 0, 0],
  [1, 25, 14, "sent", [["Monthly care plan", 1, 300, 0], ["Seasonal menu update", 3, 85, 0]], 0, 0],
  [2, 12, 30, "sent", [["Accessibility audit", 1, 3200, 0]], 0, 0],
  [0, 4, 30, "sent", [["Website build, phase 3", 32, 95, 20]], 0, 0],
  [3, 1, 14, "draft", [["Ad creative set (6 banners)", 6, 120, 0], ["Revisions", 2, 75, 0]], 0, 0],
  [1, 70, 14, "void", [["Duplicate of INV-0006", 1, 300, 0]], 0, 0],
];

const EXPENSES: [number, string, string, number][] = [
  [3, "Figma", "Software", 45], [5, "Coworking Space Co", "Rent", 420], [9, "Train tickets", "Travel", 86.4], [12, "Adobe", "Software", 59.99],
  [18, "Client lunch", "Meals", 64.5], [22, "Domain renewals", "Software", 38], [33, "Figma", "Software", 45], [35, "Coworking Space Co", "Rent", 420],
  [41, "Laptop stand", "Equipment", 89], [48, "Conference ticket", "Training", 299], [63, "Figma", "Software", 45], [65, "Coworking Space Co", "Rent", 420],
  [72, "Accountant", "Professional fees", 250], [93, "Figma", "Software", 45], [95, "Coworking Space Co", "Rent", 420], [110, "New monitor", "Equipment", 329],
  [123, "Figma", "Software", 45], [125, "Coworking Space Co", "Rent", 420], [140, "Flights to client", "Travel", 312],
];

export async function seedDemo(tx: Sql, ws: { workspaceId: string; userId: string }) {
  const today = new Date().toISOString().slice(0, 10);
  const [u] = await tx`select name from core_users where id = ${ws.userId}`;
  const me = (u?.name as string) ?? "You";
  const at = (d: string, h: number) => new Date(`${d}T${String(h).padStart(2, "0")}:00:00Z`);
  const act = (kind: string, text: string, when: Date, inv: string, client: string, user = me) =>
    tx`insert into iv_activity (workspace_id, invoice_id, client_id, kind, text, user_name, created_at) values (${ws.workspaceId}, ${inv}, ${client}, ${kind}, ${text}, ${user}, ${when})`;
  await tx`insert into iv_settings (workspace_id, business_name, address, email, tax_id, payment_details, default_tax, terms_days)
    values (${ws.workspaceId}, 'Northwind Studio', ${"221 Harbour Road\nBristol BS1 5TR\nUnited Kingdom"}, 'billing@northwind.example', 'GB 123 4567 89',
      ${"Bank: Example Bank\nIBAN: GB00 EXMP 1234 5678 9012 34\nReference: invoice number"}, 0, 14)`;
  const clientIds: string[] = [];
  for (const [name, email, address] of CLIENTS) {
    const [c] = await tx`insert into iv_clients (workspace_id, name, email, address) values (${ws.workspaceId}, ${name}, ${email}, ${address}) returning id`;
    clientIds.push(c.id as string);
  }
  const ordered = [...INVOICES].sort((a, b) => b[1] - a[1]);
  const byNumber = new Map<number, string>();
  for (const [i, [ci, ago, terms, base, lines, share, paidAfter]] of ordered.entries()) {
    const issue = addDays(today, -ago);
    const [inv] = await tx`insert into iv_invoices (workspace_id, number, client_id, issue_date, due_date, base, notes, token, sent_at, created_at)
      values (${ws.workspaceId}, ${i + 1}, ${clientIds[ci]!}, ${issue}, ${addDays(issue, terms)}, ${base},
        ${base === "draft" ? "" : "Thank you for your business!"}, ${newToken()},
        ${base === "sent" ? new Date(`${issue}T10:00:00Z`) : null}, ${new Date(`${issue}T09:00:00Z`)}) returning id`;
    const label = `INV-${String(i + 1).padStart(4, "0")}`;
    byNumber.set(i + 1, inv.id as string);
    const client = CLIENTS[ci]![0];
    // Verde Café has not opened its newest invoice; everyone else opened theirs the next day.
    const viewed = base === "sent" && !(ci === 1 && ago === 25) && ago > 1 ? addDays(issue, 1) : null;
    if (viewed) await tx`update iv_invoices set viewed_at = ${at(viewed, 15)} where id = ${inv.id}`;
    if (base === "sent") await act("sent", `Sent ${label} (${client})`, at(issue, 10), inv.id, clientIds[ci]!);
    if (viewed) await act("viewed", `${client} opened ${label}`, at(viewed, 15), inv.id, clientIds[ci]!, "Client");
    // Peak Fitness's overdue landing page: two reminders already sent by a person.
    if (ci === 3 && ago === 35) {
      const due = addDays(issue, terms);
      for (const [step, d, subject] of [["due", due, `${label} is due today`], ["late7", addDays(due, 7), `Reminder: ${label} is 7 days overdue`]] as const) {
        await tx`insert into iv_reminders (workspace_id, invoice_id, step, status, subject, body, user_name, done_on, created_at)
          values (${ws.workspaceId}, ${inv.id}, ${step}, 'sent', ${subject}, ${`Hi ${client},\n\nA reminder about invoice ${label}. You can view it here:\n(link)\n\nThank you,\nNorthwind Studio`}, ${me}, ${d}, ${at(d, 9)})`;
        await act("reminder", `Sent the “${step === "due" ? "Due today" : "First reminder"}” reminder for ${label}`, at(d, 9), inv.id, clientIds[ci]!);
      }
    }
    let total = 0;
    for (const [p, [desc, qty, unit, tax]] of lines.entries()) {
      await tx`insert into iv_lines (invoice_id, workspace_id, position, description, qty, unit_cents, tax_rate)
        values (${inv.id}, ${ws.workspaceId}, ${p}, ${desc}, ${qty}, ${Math.round(unit * 100)}, ${tax})`;
      const amount = Math.round(qty * unit * 100);
      total += amount + Math.round((amount * tax) / 100);
    }
    if (share > 0) {
      await tx`insert into iv_payments (invoice_id, workspace_id, amount_cents, paid_on, method)
        values (${inv.id}, ${ws.workspaceId}, ${Math.round(total * share)}, ${addDays(issue, paidAfter)}, ${ci === 3 ? "Card" : "Bank transfer"})`;
      await act("payment", `Recorded a payment on ${label}${share >= 1 ? ": now paid in full" : ""}`, at(addDays(issue, paidAfter), 11), inv.id, clientIds[ci]!);
    }
  }
  // Estimates: one accepted and turned into INV-0012, one waiting, one declined, one expired, one draft.
  const ESTIMATES: [number, number, [string, number, number, number][], string, string | null][] = [
    [0, 12, [["Website build, phase 3", 32, 95, 20]], "sent", "converted"],
    [2, 6, [["Telehealth discovery sprint", 1, 4800, 0], ["Clickable prototype", 1, 1900, 0]], "sent", null],
    [3, 50, [["Video ad campaign (3 spots)", 3, 1400, 0]], "sent", "declined"],
    [1, 45, [["Loyalty app, first version", 1, 6200, 0]], "sent", null],
    [2, 1, [["Annual support plan", 12, 450, 0]], "draft", null],
  ];
  for (const [n, [ci, ago, lines, base, outcome]] of ESTIMATES.entries()) {
    const issue = addDays(today, -ago);
    const [e] = await tx`insert into iv_invoices (workspace_id, kind, number, client_id, issue_date, due_date, base, notes, token, sent_at, viewed_at, accepted_at, declined_at, related_id, created_at)
      values (${ws.workspaceId}, 'estimate', ${n + 1}, ${clientIds[ci]!}, ${issue}, ${addDays(issue, 30)}, ${base}, 'Prices are valid for 30 days.', ${newToken()},
        ${base === "sent" ? at(issue, 10) : null}, ${base === "sent" ? at(addDays(issue, 1), 15) : null},
        ${outcome === "converted" ? at(addDays(issue, 4), 12) : null}, ${outcome === "declined" ? at(addDays(issue, 6), 12) : null},
        ${outcome === "converted" ? byNumber.get(12)! : null}, ${at(issue, 9)}) returning id`;
    for (const [p, [desc, qty, unit, tax]] of lines.entries()) {
      await tx`insert into iv_lines (invoice_id, workspace_id, position, description, qty, unit_cents, tax_rate)
        values (${e!.id}, ${ws.workspaceId}, ${p}, ${desc}, ${qty}, ${Math.round(unit * 100)}, ${tax})`;
    }
    if (outcome === "converted") await tx`update iv_invoices set related_id = ${e!.id} where id = ${byNumber.get(12)!}`;
  }

  // A goodwill credit of $100 on Brightlabs' part-paid support invoice.
  const [cn] = await tx`insert into iv_invoices (workspace_id, kind, number, client_id, issue_date, due_date, base, notes, token, sent_at, related_id, created_at)
    values (${ws.workspaceId}, 'credit', 1, ${clientIds[0]!}, ${addDays(today, -3)}, ${addDays(today, -3)}, 'sent', 'Goodwill discount for the delayed launch.', ${newToken()},
      ${at(addDays(today, -3), 11)}, ${byNumber.get(9)!}, ${at(addDays(today, -3), 10)}) returning id`;
  await tx`insert into iv_lines (invoice_id, workspace_id, position, description, qty, unit_cents, tax_rate)
    values (${cn!.id}, ${ws.workspaceId}, 0, 'Goodwill discount (launch delay)', 1, 10000, 0)`;
  await act("credit", "Sent CN-0001 (Brightlabs Ltd)", at(addDays(today, -3), 11), cn!.id as string, clientIds[0]!);

  // Two recurring invoices (Verde's monthly care plan, Brightlabs' quarterly support); their next drafts are still in the future.
  const careDay = addDays(today, 6);
  await tx`insert into iv_schedules (workspace_id, template_id, every_months, anchor_day, next_on) values (${ws.workspaceId}, ${byNumber.get(6)!}, 1, ${Number(careDay.slice(8, 10))}, ${careDay})`;
  const supportDay = addDays(today, 20);
  await tx`insert into iv_schedules (workspace_id, template_id, every_months, anchor_day, next_on) values (${ws.workspaceId}, ${byNumber.get(9)!}, 3, ${Number(supportDay.slice(8, 10))}, ${supportDay})`;

  // Everything above is in the business currency (USD); write it down rather than leave it blank.
  await tx`update iv_invoices set currency = 'USD' where workspace_id = ${ws.workspaceId} and currency = ''`;

  // G12a: a client billed in euros with two open invoices (one payment can cover both), and a saved template.
  const [eu] = await tx`insert into iv_clients (workspace_id, name, email, address, currency)
    values (${ws.workspaceId}, 'Atelier Nord GmbH', 'accounts@ateliernord.example', 'Torstrasse 12, 10119 Berlin, Germany', 'EUR') returning id`;
  const [{ next }] = await tx`select coalesce(max(number), 0) + 1 as next from iv_invoices where workspace_id = ${ws.workspaceId} and kind = 'invoice'`;
  for (const [k, [ago, desc, cents]] of ([[40, "Brand guidelines, part 1", 180000], [12, "Brand guidelines, part 2", 95000]] as const).entries()) {
    const issue = addDays(today, -ago);
    const [inv] = await tx`insert into iv_invoices (workspace_id, number, client_id, issue_date, due_date, base, notes, token, sent_at, created_at, currency)
      values (${ws.workspaceId}, ${Number(next) + k}, ${eu!.id}, ${issue}, ${addDays(issue, 30)}, 'sent', 'Payable within 30 days.', ${newToken()},
        ${at(issue, 10)}, ${at(issue, 9)}, 'EUR') returning id`;
    await tx`insert into iv_lines (invoice_id, workspace_id, position, description, qty, unit_cents, tax_rate)
      values (${inv!.id}, ${ws.workspaceId}, 0, ${desc}, 1, ${cents}, 19)`;
  }
  await tx`insert into iv_templates (workspace_id, name, notes, lines)
    values (${ws.workspaceId}, 'Monthly care plan', 'Thank you for your business.', ${tx.json([
      { description: "Website care plan (updates, backups, monitoring)", qty: 1, unit_cents: 45000, tax_rate: 0 },
      { description: "Extra support hours", qty: 2, unit_cents: 9000, tax_rate: 0 },
    ])})`;

  for (const [ago, vendor, category, amount] of EXPENSES) {
    await tx`insert into iv_expenses (workspace_id, spent_on, vendor, category, amount_cents)
      values (${ws.workspaceId}, ${addDays(today, -ago)}, ${vendor}, ${category}, ${Math.round(amount * 100)})`;
  }

  // G12b: a bank statement to match — one transfer that is already recorded as a payment, one that names an open
  // invoice (a part payment not recorded yet), and bank interest that is not a client payment.
  const [imp] = await tx`insert into iv_bank_imports (workspace_id, file_name, currency, added, duplicates, skipped, user_name)
    values (${ws.workspaceId}, 'bank-statement.csv', 'USD', 3, 0, 0, 'Alex Morgan') returning id`;
  const [paid] = await tx`select p.amount_cents, to_char(p.paid_on, 'YYYY-MM-DD') as paid_on, coalesce(c.name, 'CLIENT') as client
    from iv_payments p join iv_invoices i on i.id = p.invoice_id left join iv_clients c on c.id = i.client_id
    where p.workspace_id = ${ws.workspaceId} and i.currency = 'USD' order by p.paid_on desc limit 1`;
  const [owed] = await tx`select i.number, coalesce(c.name, 'CLIENT') as client from iv_invoices i left join iv_clients c on c.id = i.client_id
    where i.workspace_id = ${ws.workspaceId} and i.kind = 'invoice' and i.base = 'sent' and i.currency = 'USD'
      and not exists (select 1 from iv_payments p where p.invoice_id = i.id) order by i.number desc limit 1`;
  const lines: [string, string, number][] = [
    ...(paid ? [[paid.paid_on as string, `FASTER PAYMENT ${(paid.client as string).toUpperCase()}`, paid.amount_cents as number] as [string, string, number]] : []),
    ...(owed ? [[addDays(today, -1), `${(owed.client as string).toUpperCase()} REF INV-${String(owed.number).padStart(4, "0")} PART`, 10000] as [string, string, number]] : []),
    [addDays(today, -2), "INTEREST PAID", 312],
  ];
  for (const [d, text, cents] of lines) {
    await tx`insert into iv_bank_lines (workspace_id, import_id, booked_on, description, amount_cents, currency)
      values (${ws.workspaceId}, ${imp!.id}, ${d}, ${text}, ${cents}, 'USD')`;
  }
}
