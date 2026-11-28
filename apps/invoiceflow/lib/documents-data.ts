import "server-only";
import { sql } from "@p10/core/db.ts";
import { EVERY, runsDue } from "./documents.ts";
import { addDays } from "./money.ts";
import { createDraft, getInvoice, getSettings, isUuid, labelFor, listDocs, saveDraft, today } from "./invoices.ts";
import { newToken } from "./seed.ts";
import { logActivity } from "./tracker-data.ts";
import { notify } from "@p10/core/notify.ts";

/** Estimates, credit notes and recurring schedules. Workspace-scoped; inside sql().begin only `tx` is used. */

export async function newEstimate(ws: string, user: string, clientId?: string) {
  const id = await createDraft(ws, clientId, "estimate");
  const e = await getInvoice(ws, id);
  if (e) await logActivity(ws, user, "created", `Created estimate ${e.label}`, { invoiceId: id, clientId: e.client_id });
  return id;
}

/** Starts a credit note for what is still owed on an invoice. The person edits the amount before issuing it. */
export async function newCredit(ws: string, user: string, invoiceId: string) {
  const inv = await getInvoice(ws, invoiceId);
  if (!inv || inv.kind !== "invoice") return { error: "Invoice not found." };
  if (inv.base !== "sent" || inv.balance <= 0) return { error: "Credit notes are for sent invoices that still have something owed." };
  const id = await createDraft(ws, inv.client_id ?? undefined, "credit", inv.id);
  const d = (await getInvoice(ws, id))!;
  await saveDraft(ws, id, {
    clientId: inv.client_id ?? "", issue: d.issue_date, due: d.due_date, notes: `Credit against invoice ${inv.label}.`,
    lines: [{ description: `Credit for ${inv.label}`, qty: 1, unit: (inv.balance / 100).toFixed(2), tax: 0 }],
  });
  await logActivity(ws, user, "created", `Started credit note ${d.label} for ${inv.label}`, { invoiceId: id, clientId: inv.client_id });
  return { id };
}

export async function decideEstimate(ws: string, user: string, id: string, decision: "accepted" | "declined") {
  const e = await getInvoice(ws, id);
  if (!e || e.kind !== "estimate") return { error: "Estimate not found." };
  if (!["sent", "expired", "accepted", "declined"].includes(e.status)) return { error: "Only a sent estimate can be accepted or declined." };
  await sql()`update iv_invoices set accepted_at = ${decision === "accepted" ? new Date() : null}, declined_at = ${decision === "declined" ? new Date() : null}
    where id = ${id} and workspace_id = ${ws}`;
  await logActivity(ws, user, "estimate", `Marked estimate ${e.label} as ${decision}`, { invoiceId: id, clientId: e.client_id });
  return { ok: true as const };
}

/** The client accepts from their link. Only a sent estimate that is still valid can be accepted this way. */
export async function acceptByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return { error: "Not found." };
  const [r] = await sql()`select id, workspace_id from iv_invoices where token = ${token} and kind = 'estimate' and base = 'sent'`;
  if (!r) return { error: "Not found." };
  const e = (await getInvoice(r.workspace_id as string, r.id as string))!;
  if (e.status !== "sent") return { error: e.status === "expired" ? "This estimate has expired. Please ask for a new one." : "This estimate was already answered." };
  await sql()`update iv_invoices set accepted_at = now() where id = ${e.id} and accepted_at is null and declined_at is null`;
  await logActivity(r.workspace_id as string, "Client", "estimate", `${e.client_name ?? "The client"} accepted estimate ${e.label}`, { invoiceId: e.id, clientId: e.client_id });
  await notify("invoiceflow", r.workspace_id as string, { to: "all", kind: "estimate_accepted", href: `/app/invoices/${e.id}`, body: `${e.client_name ?? "The client"} accepted estimate ${e.label}.` });
  return { ok: true as const };
}

/** Turns an estimate into a draft invoice with the same client, lines and note. */
export async function convertEstimate(ws: string, user: string, id: string) {
  const e = await getInvoice(ws, id);
  if (!e || e.kind !== "estimate") return { error: "Estimate not found." };
  if (e.status === "converted") return { error: "This estimate is already an invoice." };
  if (!["sent", "accepted", "expired"].includes(e.status)) return { error: "Send the estimate first; a declined or void estimate cannot become an invoice." };
  const invId = await createDraft(ws, e.client_id ?? undefined, "invoice", e.id);
  const d = (await getInvoice(ws, invId))!;
  await saveDraft(ws, invId, {
    clientId: e.client_id ?? "", issue: d.issue_date, due: d.due_date, notes: e.notes,
    lines: e.lines.map((l) => ({ description: l.description, qty: l.qty, unit: (l.unit_cents / 100).toFixed(2), tax: l.tax_rate })),
  });
  await sql()`update iv_invoices set related_id = ${invId}, accepted_at = coalesce(accepted_at, now()) where id = ${e.id} and workspace_id = ${ws}`;
  await logActivity(ws, user, "created", `Turned estimate ${e.label} into invoice ${d.label}`, { invoiceId: invId, clientId: e.client_id });
  return { id: invId };
}

// ---------- Recurring ----------

export type Schedule = { id: string; template_id: string; every_months: number; anchor_day: number; next_on: string; active: boolean };

export async function scheduleFor(ws: string, invoiceId: string) {
  if (!isUuid(invoiceId)) return null;
  const [s] = await sql()`select id, template_id, every_months, anchor_day, to_char(next_on, 'YYYY-MM-DD') as next_on, active
    from iv_schedules where workspace_id = ${ws} and template_id = ${invoiceId}`;
  return (s ?? null) as Schedule | null;
}

export async function createSchedule(ws: string, user: string, input: { invoiceId: string; every: number; start: string }) {
  const inv = await getInvoice(ws, input.invoiceId);
  if (!inv || inv.kind !== "invoice") return { error: "Invoice not found." };
  if (inv.base === "void") return { error: "A void invoice cannot repeat." };
  if (!inv.client_id) return { error: "Choose a client first." };
  if (!(EVERY as readonly number[]).includes(input.every)) return { error: "Choose how often it repeats." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.start) || input.start <= today()) return { error: "The first repeat must be after today." };
  const r = await sql()`insert into iv_schedules (workspace_id, template_id, every_months, anchor_day, next_on)
    values (${ws}, ${inv.id}, ${input.every}, ${Number(input.start.slice(8, 10))}, ${input.start}) on conflict (template_id) do nothing returning id`;
  if (!r.length) return { error: "This invoice already repeats." };
  await logActivity(ws, user, "recurring", `Set ${inv.label} to repeat from ${input.start}`, { invoiceId: inv.id, clientId: inv.client_id });
  return { ok: true as const };
}

export async function listSchedules(ws: string) {
  const rows = await sql()`select s.id, s.template_id, s.every_months, s.anchor_day, to_char(s.next_on, 'YYYY-MM-DD') as next_on, s.active,
      (select count(*)::int from iv_invoices x where x.schedule_id = s.id) as made,
      (select max(x.number) from iv_invoices x where x.schedule_id = s.id) as last_number
    from iv_schedules s where s.workspace_id = ${ws} order by s.next_on`;
  return rows as unknown as (Schedule & { made: number; last_number: number | null })[];
}

export async function setScheduleActive(ws: string, user: string, id: string, active: boolean) {
  if (!isUuid(id)) return;
  await sql()`update iv_schedules set active = ${active} where id = ${id} and workspace_id = ${ws}`;
  await logActivity(ws, user, "recurring", active ? "Resumed a recurring invoice" : "Paused a recurring invoice");
}

export async function deleteSchedule(ws: string, user: string, id: string) {
  if (!isUuid(id)) return;
  await sql()`delete from iv_schedules where id = ${id} and workspace_id = ${ws}`;
  await logActivity(ws, user, "recurring", "Stopped a recurring invoice");
}

/**
 * Creates the DRAFT invoices that are due (a person still checks and sends them). Runs when the app is opened.
 * `force` makes the next one now, for the "Create now" button, and moves the schedule on by one period.
 */
export async function runRecurring(ws: string, opts: { force?: string } = {}) {
  const t = today();
  const s = await getSettings(ws);
  const made = await sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`iv:${ws}:invoice`}))`;
    const due = await tx`select id, template_id, every_months, anchor_day, to_char(next_on, 'YYYY-MM-DD') as next_on from iv_schedules
      where workspace_id = ${ws} and active and (next_on <= ${t} or id = ${opts.force && isUuid(opts.force) ? opts.force : null})`;
    const out: { label: string; id: string; client: string | null }[] = [];
    for (const sc of due) {
      const run = runsDue({ next_on: sc.next_on as string, every: sc.every_months as number, anchor_day: sc.anchor_day as number }, t);
      const dates = run.dates.length ? run.dates : [t];
      const next = run.dates.length ? run.next : runsDue({ next_on: sc.next_on as string, every: sc.every_months as number, anchor_day: sc.anchor_day as number }, sc.next_on as string, 1).next;
      for (const issue of dates) {
        const [tpl] = await tx`select client_id, notes, currency from iv_invoices where id = ${sc.template_id}`;
        const [n] = await tx`select coalesce(max(number), 0) + 1 as next from iv_invoices where workspace_id = ${ws} and kind = 'invoice'`;
        const [inv] = await tx`insert into iv_invoices (workspace_id, kind, number, client_id, issue_date, due_date, notes, token, schedule_id, currency)
          values (${ws}, 'invoice', ${n!.next}, ${tpl!.client_id}, ${issue}, ${addDays(issue, s.terms_days)}, ${tpl!.notes}, ${newToken()}, ${sc.id}, ${(tpl!.currency as string) || s.currency}) returning id`;
        await tx`insert into iv_lines (invoice_id, workspace_id, position, description, qty, unit_cents, tax_rate)
          select ${inv!.id}, ${ws}, position, description, qty, unit_cents, tax_rate from iv_lines where invoice_id = ${sc.template_id}`;
        out.push({ label: labelFor(s, "invoice", n!.next as number), id: inv!.id as string, client: tpl!.client_id as string | null });
      }
      await tx`update iv_schedules set next_on = ${next} where id = ${sc.id}`;
    }
    return out;
  });
  for (const m of made) await logActivity(ws, "Recurring", "created", `Made draft ${m.label} from a recurring invoice`, { invoiceId: m.id, clientId: m.client });
  return made;
}

/** For the Estimates and Credit notes pages. */
export const listEstimates = (ws: string) => listDocs(ws, "estimate");
export const listCredits = (ws: string) => listDocs(ws, "credit");

/** Past vendors and categories, for expense category suggestions. */
export async function expenseHistory(ws: string) {
  const rows = await sql()`select vendor, category from iv_expenses where workspace_id = ${ws} order by spent_on desc limit 500`;
  return rows as unknown as { vendor: string; category: string }[];
}
