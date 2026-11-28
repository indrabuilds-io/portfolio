"use server";

import { redirect } from "next/navigation";
import { deleteTemplate, draftFromTemplate, recordReceipt, saveTemplate } from "@/lib/g12.ts";
import { importStatement, matchToPayment, recordFromLine, setLineStatus } from "@/lib/g12b.ts";
import { readBillFile, type BillResult } from "@/lib/g12c.ts";
import { revalidatePath } from "next/cache";
import { sql } from "@p10/core/db.ts";
import { auth } from "@/lib/auth.ts";
import {
  addExpense,
  addPayment,
  createClient,
  createDraft,
  deleteDraft,
  deleteExpense,
  deletePayment,
  duplicate,
  markSent,
  saveDraft,
  updateSettings,
  voidInvoice,
  getInvoice,
  isUuid,
  type DraftInput,
} from "@/lib/invoices.ts";
import { logActivity, recordReminder, rewriteReminder } from "@/lib/tracker-data.ts";
import {
  acceptByToken, convertEstimate, createSchedule, decideEstimate, deleteSchedule, newCredit, newEstimate, runRecurring, setScheduleActive,
} from "@/lib/documents-data.ts";

type FormState = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
const all = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
const refresh = () => revalidatePath("/", "layout");

// ---------- Sign-in ----------
export async function signInAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await auth.signIn({ email: str(fd, "email"), password: str(fd, "password"), code: str(fd, "otp") });
  if ("error" in r) return { error: r.error, values: { email: str(fd, "email"), ...(r.twoStep ? { twoStep: "1" } : {}) } };
  redirect("/app/start"); // start page from Preferences (G2e)
}

export async function signUpAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await auth.signUp({ name: str(fd, "fullname"), email: str(fd, "email"), password: str(fd, "password") });
  if ("error" in r) return { error: r.error, values: { fullname: str(fd, "fullname"), email: str(fd, "email") } };
  redirect("/app");
}

export async function demoAction() {
  await auth.startDemo();
  redirect("/app");
}

export async function signOutAction() {
  await auth.signOut();
  redirect("/");
}

// ---------- Invoices ----------
export async function newInvoiceAction(fd: FormData) {
  const s = await auth.requireEditor();
  const id = await createDraft(s.workspaceId, str(fd, "clientId") || undefined);
  const inv = await getInvoice(s.workspaceId, id);
  if (inv) await logActivity(s.workspaceId, s.name, "created", `Created draft ${inv.label}`, { invoiceId: id, clientId: inv.client_id });
  refresh();
  redirect(`/app/invoices/${id}`);
}

export async function saveDraftAction(id: string, input: DraftInput) {
  const s = await auth.requireEditor();
  const r = await saveDraft(s.workspaceId, id, input);
  refresh();
  return r;
}

async function invoiceStep(fd: FormData, fn: (ws: string, id: string) => Promise<{ error?: string; ok?: boolean; id?: string }>, verb?: string): Promise<FormState> {
  const s = await auth.requireEditor();
  const before = verb ? await getInvoice(s.workspaceId, str(fd, "id")) : null;
  const r = await fn(s.workspaceId, str(fd, "id"));
  if (!r.error && before && verb) await logActivity(s.workspaceId, s.name, verb.split(" ")[0]!.toLowerCase(), `${verb} ${before.label}${before.client_name ? ` (${before.client_name})` : ""}`, { invoiceId: verb === "Deleted draft" ? null : before.id, clientId: before.client_id });
  refresh();
  return r.error ? { error: r.error } : { ok: true };
}

export async function sendAction(_: FormState, fd: FormData) {
  return invoiceStep(fd, markSent, "Sent");
}

export async function voidAction(_: FormState, fd: FormData) {
  return invoiceStep(fd, voidInvoice, "Voided");
}

export async function deleteDraftAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await invoiceStep(fd, deleteDraft, "Deleted draft");
  if (r?.error) return r;
  redirect("/app/invoices");
}

export async function duplicateAction(fd: FormData) {
  const s = await auth.requireEditor();
  const r = await duplicate(s.workspaceId, str(fd, "id"));
  refresh();
  if ("id" in r && r.id) redirect(`/app/invoices/${r.id}`);
}

export async function paymentAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = all(fd);
  const r = await addPayment(s.workspaceId, str(fd, "id"), { amount: str(fd, "amount"), date: str(fd, "date"), method: str(fd, "method") });
  if ("error" in r) return { error: r.error, values };
  const inv = await getInvoice(s.workspaceId, str(fd, "id"));
  if (inv) await logActivity(s.workspaceId, s.name, "payment", `Recorded a payment on ${inv.label}${inv.balance <= 0 ? ": now paid in full" : ""}`, { invoiceId: inv.id, clientId: inv.client_id });
  refresh();
  return { ok: true };
}

export async function deletePaymentAction(fd: FormData) {
  const s = await auth.requireEditor();
  const [p] = await sql()`select invoice_id from iv_payments where id = ${isUuid(str(fd, "paymentId")) ? str(fd, "paymentId") : null} and workspace_id = ${s.workspaceId}`;
  await deletePayment(s.workspaceId, str(fd, "paymentId"));
  const inv = p ? await getInvoice(s.workspaceId, p.invoice_id as string) : null;
  if (inv) await logActivity(s.workspaceId, s.name, "payment_removed", `Removed a payment from ${inv.label}`, { invoiceId: inv.id, clientId: inv.client_id });
  refresh();
}

// ---------- Clients, expenses, settings ----------
export async function clientAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = all(fd);
  const r = await createClient(s.workspaceId, { name: str(fd, "clientName"), email: str(fd, "email"), address: str(fd, "address"), currency: str(fd, "currency") });
  if ("error" in r) return { error: r.error, values };
  await logActivity(s.workspaceId, s.name, "client", `Added client ${str(fd, "clientName").trim()}`, { clientId: r.id });
  refresh();
  return { ok: true };
}

export async function expenseAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = all(fd);
  const r = await addExpense(s.workspaceId, { date: str(fd, "date"), vendor: str(fd, "vendor"), category: str(fd, "category"), amount: str(fd, "amount"), note: str(fd, "note") });
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

export async function deleteExpenseAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteExpense(s.workspaceId, str(fd, "id"));
  refresh();
}

export async function settingsAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = all(fd);
  const r = await updateSettings(s.workspaceId, values);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

// ---------- Payment tracker ----------
/** One form, three buttons: record as sent, skip, or ask Claude to rewrite the draft (the person still reviews it). */
export async function reminderAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = all(fd);
  const intent = str(fd, "intent");
  if (intent === "rewrite") {
    const r = await rewriteReminder(s.workspaceId, { invoiceId: str(fd, "id"), subject: str(fd, "subject"), body: str(fd, "body"), tone: str(fd, "tone") });
    if ("error" in r) return { error: r.error, values };
    return { values: { ...values, subject: r.subject, body: r.body, note: "Rewritten by Claude. Read it before sending." } };
  }
  const r = await recordReminder(s.workspaceId, s.name, { invoiceId: str(fd, "id"), step: str(fd, "step"), status: intent === "skip" ? "skipped" : "sent", subject: str(fd, "subject"), body: str(fd, "body") });
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

// ---------- Estimates, credit notes, recurring ----------
export async function newEstimateAction(fd: FormData) {
  const s = await auth.requireEditor();
  const id = await newEstimate(s.workspaceId, s.name, str(fd, "clientId") || undefined);
  refresh();
  redirect(`/app/invoices/${id}`);
}

export async function estimateDecisionAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const intent = str(fd, "intent");
  if (intent === "convert") {
    const r = await convertEstimate(s.workspaceId, s.name, str(fd, "id"));
    if ("error" in r) return { error: r.error };
    refresh();
    redirect(`/app/invoices/${r.id}`);
  }
  const r = await decideEstimate(s.workspaceId, s.name, str(fd, "id"), intent === "decline" ? "declined" : "accepted");
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

/** Public: the client accepts an estimate from its link. */
export async function publicAcceptAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await acceptByToken(str(fd, "token"));
  if ("error" in r) return { error: r.error };
  revalidatePath(`/i/${str(fd, "token")}`);
  return { ok: true };
}

export async function newCreditAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await newCredit(s.workspaceId, s.name, str(fd, "id"));
  if ("error" in r) return { error: r.error };
  refresh();
  redirect(`/app/invoices/${r.id}`);
}

export async function scheduleAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await createSchedule(s.workspaceId, s.name, { invoiceId: str(fd, "id"), every: Number(str(fd, "every")), start: str(fd, "start") });
  if ("error" in r) return { error: r.error, values: all(fd) };
  refresh();
  return { ok: true };
}

export async function scheduleControlAction(fd: FormData) {
  const s = await auth.requireEditor();
  const id = str(fd, "schedule");
  const intent = str(fd, "intent");
  if (intent === "delete") await deleteSchedule(s.workspaceId, s.name, id);
  else if (intent === "pause" || intent === "resume") await setScheduleActive(s.workspaceId, s.name, id, intent === "resume");
  else if (intent === "now") await runRecurring(s.workspaceId, { force: id });
  refresh();
}

// ---------- G12a: templates and one payment across several invoices ----------
export async function saveTemplateAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await saveTemplate(s.workspaceId, str(fd, "id"), str(fd, "templateName"));
  if ("error" in r) return { error: r.error, values: { templateName: str(fd, "templateName") } };
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function fromTemplateAction(fd: FormData) {
  const s = await auth.requireEditor();
  const r = await draftFromTemplate(s.workspaceId, str(fd, "template"), str(fd, "clientId"));
  if (!("id" in r)) redirect("/app/invoices?template_error=1");
  revalidatePath("/app", "layout");
  redirect(`/app/invoices/${r.id}`);
}

export async function deleteTemplateAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteTemplate(s.workspaceId, str(fd, "template"));
  revalidatePath("/app", "layout");
}

export async function receiptAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const parts = fd.getAll("invoice").map((id) => ({ id: String(id), amount: str(fd, `part_${String(id)}`) }));
  const r = await recordReceipt(s.workspaceId, s.name, {
    clientId: str(fd, "clientId"), currency: str(fd, "currency"), amount: str(fd, "amount"), date: str(fd, "date"), method: str(fd, "method"), parts,
  });
  if ("error" in r) return { error: r.error, values };
  revalidatePath("/app", "layout");
  return { ok: true, values: { count: String(r.count) } };
}

// ---------- G12b: bank statement matching ----------
export async function importStatementAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) return { error: "Choose a CSV file exported from your bank." };
  if (f.size > 1024 * 1024) return { error: "Statements can be up to 1 MB." };
  const r = await importStatement(s.workspaceId, s.name, { name: f.name, text: await f.text(), currency: str(fd, "currency"), order: str(fd, "order") });
  if ("error" in r) return { error: r.error, values: { currency: str(fd, "currency"), order: str(fd, "order") } };
  revalidatePath("/app", "layout");
  return { ok: true, values: { added: String(r.added), duplicates: String(r.duplicates), skipped: String(r.skipped) } };
}

/** One form for every decision on a statement line: match a payment, record on an invoice, ignore, reopen. */
export async function bankLineAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const line = str(fd, "line");
  const what = str(fd, "do");
  const r = what === "match" ? await matchToPayment(s.workspaceId, s.name, line, str(fd, "payment"))
    : what === "record" ? await recordFromLine(s.workspaceId, s.name, line, str(fd, "invoice"))
    : what === "ignore" || what === "reopen" ? await setLineStatus(s.workspaceId, s.name, line, what === "ignore" ? "ignored" : "open")
    : { error: "Unknown action." };
  if ("error" in r && r.error) return { error: r.error };
  revalidatePath("/app", "layout");
  return { ok: true };
}

// ---------- G12c: read a supplier's bill into a proposed expense ----------
/** Reads the file and returns proposed values. Nothing is saved; the expense form does that after the person checks it. */
export async function readBillAction(_: { error?: string; bill?: BillResult; n?: number } | undefined, fd: FormData) {
  const s = await auth.requireEditor();
  const f = fd.get("bill");
  if (!(f instanceof File) || f.size === 0) return { error: "Choose the bill to read." };
  const r = await readBillFile(s.workspaceId, f.name, new Uint8Array(await f.arrayBuffer()), str(fd, "order") === "mdy" ? "mdy" : "dmy");
  if ("error" in r) return { error: r.error };
  return { bill: r, n: Date.now() };
}
