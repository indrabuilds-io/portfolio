"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { allow, clientIp } from "@p10/core/limit.ts";
import { auth } from "@/lib/auth.ts";
import { updateCustomer } from "@/lib/customers.ts";
import {
  addMessage,
  createTicket,
  customerReply,
  rateTicket,
  deleteReply,
  saveReply,
  updateTicket,
  workspaceForForm,
} from "@/lib/tickets.ts";
import { draftReply } from "@/lib/draft.ts";
import { insightsWithClaude } from "@/lib/insights.ts";
import { markRead } from "@/lib/alerts.ts";
import { articleFeedback, deleteArticle, saveArticle, suggestArticles } from "@/lib/kb.ts";
import { bulkIds, bulkMessage } from "@p10/core/views-rules.ts";
import { deleteTemplate, saveSla, saveTemplate, setRule } from "@/lib/settings.ts";

type FormState = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
async function uploadsOf(fd: FormData) {
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  return Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
}
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");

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

// ---------- Agent actions ----------
export async function replyAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const number = Number(str(fd, "number"));
  const kind = str(fd, "kind") === "note" ? "note" : "reply";
  const r = await addMessage(s.workspaceId, { id: s.userId, name: s.name }, number, {
    body: str(fd, "body"),
    kind,
    status: str(fd, "status") || undefined,
  }, await uploadsOf(fd));
  if ("error" in r) return { error: r.error, values: { body: str(fd, "body") } };
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function updateTicketAction(fd: FormData) {
  const s = await auth.requireEditor();
  const number = Number(str(fd, "number"));
  const patch: Record<string, string> = {};
  for (const k of ["status", "priority", "assignee", "tags", "category"]) if (fd.has(k)) patch[k] = str(fd, k);
  await updateTicket(s.workspaceId, { id: s.userId, name: s.name }, number, patch);
  revalidatePath("/app", "layout");
}

export async function newTicketAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = Object.fromEntries(["subject", "body", "customer", "email", "priority"].map((k) => [k, str(fd, k)]));
  const r = await createTicket(s.workspaceId, {
    subject: values.subject!,
    body: values.body!,
    name: values.customer!,
    email: values.email!,
    priority: values.priority,
    channel: "manual",
    assignee: str(fd, "assignee") || null,
    category: str(fd, "category") || undefined,
  });
  if ("error" in r) return { error: r.error, values };
  revalidatePath("/app", "layout");
  redirect(`/app/t/${r.number}`);
}

export async function saveReplyAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await saveReply(s.workspaceId, str(fd, "title"), str(fd, "body"));
  if ("error" in r) return { error: r.error, values: { title: str(fd, "title"), body: str(fd, "body") } };
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function deleteReplyAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteReply(s.workspaceId, str(fd, "id"));
  revalidatePath("/app", "layout");
}

// ---------- Public (customers, no sign-in) ----------
export async function submitTicketAction(_: FormState, fd: FormData): Promise<FormState> {
  const values = Object.fromEntries(["subject", "body", "customer", "email"].map((k) => [k, str(fd, k)]));
  if (str(fd, "website")) return { ok: true }; // honeypot: bots fill hidden fields
  if (!allow(`submit:${await clientIp()}`, 5, 10 * 60_000))
    return { error: "Too many requests. Please try again in a few minutes.", values };
  const ws = await workspaceForForm(str(fd, "ws"));
  if (!ws) return { error: "This support form is not available." };
  const r = await createTicket(ws.id, {
    subject: values.subject!,
    body: values.body!,
    name: values.customer!,
    email: values.email!,
    channel: "web",
  }, (await uploadsOf(fd)).slice(0, 3));
  if ("error" in r) return { error: r.error, values };
  redirect(`/status/${r.token}?new=1`);
}

export async function customerReplyAction(_: FormState, fd: FormData): Promise<FormState> {
  if (!allow(`creply:${await clientIp()}`, 20, 10 * 60_000))
    return { error: "Too many messages. Please wait a few minutes.", values: { body: str(fd, "body") } };
  const token = str(fd, "token");
  const r = await customerReply(token, str(fd, "body"), (await uploadsOf(fd)).slice(0, 3));
  if ("error" in r) return { error: r.error, values: { body: str(fd, "body") } };
  revalidatePath(`/status/${token}`);
  return { ok: true };
}

// ---------- Customers ----------
export async function updateCustomerAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = { name: str(fd, "name"), company: str(fd, "company"), notes: str(fd, "notes") };
  const r = await updateCustomer(s.workspaceId, str(fd, "id"), values);
  if ("error" in r) return { error: r.error, values };
  revalidatePath("/app", "layout");
  return { ok: true };
}

// ---------- AI draft ----------
export async function draftReplyAction(number: number) {
  const s = await auth.requireEditor();
  return draftReply(s.workspaceId, Number(number), s.name);
}

// ---------- Knowledge base ----------
export async function saveArticleAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = { title: str(fd, "title"), category: str(fd, "category"), body: str(fd, "body"), published: str(fd, "published") };
  const r = await saveArticle(s.workspaceId, s.name, {
    id: str(fd, "id") || undefined,
    title: values.title,
    category: values.category,
    body: values.body,
    published: values.published === "on",
  });
  if ("error" in r) return { error: r.error, values };
  revalidatePath("/app", "layout");
  revalidatePath("/help", "layout");
  redirect(`/app/kb?saved=${r.id}`);
}

export async function deleteArticleAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteArticle(s.workspaceId, str(fd, "id"));
  revalidatePath("/app", "layout");
  revalidatePath("/help", "layout");
  redirect("/app/kb");
}

/** Public: "Was this article helpful?" One vote per article per visitor IP per day. */
export async function articleFeedbackAction(ws: string, slug: string, helpful: boolean) {
  const ip = await clientIp();
  if (!allow(`kbvote:${ip}:${ws}:${slug}`, 1, 24 * 60 * 60_000) || !allow(`kbvotes:${ip}`, 30, 60 * 60_000)) return { ok: true };
  const w = await workspaceForForm(String(ws));
  if (w) await articleFeedback(w.id, String(slug), Boolean(helpful));
  return { ok: true };
}

/** Public: help articles that fit what the customer is typing on the support form. */
export async function suggestForFormAction(ws: string, text: string) {
  if (!allow(`kbsuggest:${await clientIp()}`, 60, 10 * 60_000)) return [];
  const w = await workspaceForForm(String(ws));
  if (!w || typeof text !== "string") return [];
  const found = await suggestArticles(w.id, text.slice(0, 2000), { publishedOnly: true });
  return found.map((a) => ({ slug: a.slug, title: a.title, category: a.category }));
}

// ---------- Insights, notifications, feedback ----------
export async function insightsWithClaudeAction(number: number) {
  const s = await auth.requireEditor();
  const r = await insightsWithClaude(s.workspaceId, Number(number));
  revalidatePath("/app", "layout");
  return r;
}

export async function openNotificationAction(fd: FormData) {
  const s = await auth.requireEditor();
  const number = await markRead(s.workspaceId, s.userId, Number(str(fd, "id")));
  revalidatePath("/app", "layout");
  redirect(number ? `/app/t/${number}` : "/app/notifications");
}

export async function markAllReadAction() {
  const s = await auth.requireEditor();
  await markRead(s.workspaceId, s.userId);
  revalidatePath("/app", "layout");
}

export async function rateTicketAction(_: FormState, fd: FormData): Promise<FormState> {
  const values = { rating: str(fd, "rating"), comment: str(fd, "comment") };
  if (!allow(`rate:${await clientIp()}`, 10, 10 * 60_000)) return { error: "Too many tries. Please wait a few minutes.", values };
  const token = str(fd, "token");
  const r = await rateTicket(token, Number(values.rating), values.comment);
  if ("error" in r) return { error: r.error, values };
  revalidatePath(`/status/${token}`);
  return { ok: true };
}

/** Bulk actions on the ticket list: each ticket goes through updateTicket, like its own form (events, escalation, notifications). */
export async function bulkTicketsAction(_: { ok?: boolean; message?: string; error?: string } | undefined, fd: FormData) {
  const s = await auth.requireEditor();
  const numbers = bulkIds(fd.getAll("ids"), /^\d{1,9}$/).map(Number);
  const op = String(fd.get("op"));
  const patch = op === "assign_me" ? { assignee: s.userId } : op === "solved" || op === "closed" ? { status: op } : null;
  if (!patch) return { error: "Unknown action." };
  if (!numbers.length) return { error: "Select at least one ticket." };
  let done = 0;
  for (const n of numbers) if (!("error" in ((await updateTicket(s.workspaceId, { id: s.userId, name: s.name }, n, patch)) ?? {}))) done++;
  revalidatePath("/app", "layout");
  return { ok: true, message: bulkMessage(done, numbers.length, ["ticket", "tickets"], op === "assign_me" ? "assigned to you" : op === "solved" ? "marked solved" : "closed") };
}

// ---------- G6 settings: reply-time targets, auto-assign rules, templates (owners and admins) ----------
export type SettingsState = { ok?: boolean; error?: string; message?: string; values?: Record<string, string> } | undefined;

const settingsAdmin = async () => {
  const s = await auth.requireEditor();
  return s.role === "owner" || s.role === "admin" ? s : null;
};

export async function saveSlaAction(_: SettingsState, fd: FormData): Promise<SettingsState> {
  const s = await settingsAdmin();
  if (!s) return { error: "Only owners and admins can change the targets." };
  const r = await saveSla(s.workspaceId, { urgent: str(fd, "urgent"), high: str(fd, "high"), normal: str(fd, "normal"), low: str(fd, "low") });
  if ("error" in r) return { error: r.error };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Targets saved." };
}

export async function setRuleAction(fd: FormData) {
  const s = await settingsAdmin();
  if (!s) return;
  await setRule(s.workspaceId, str(fd, "category"), str(fd, "assignee"));
  revalidatePath("/app/settings");
}

export async function saveTemplateAction(_: SettingsState, fd: FormData): Promise<SettingsState> {
  const s = await settingsAdmin();
  if (!s) return { error: "Only owners and admins can change templates." };
  const values = Object.fromEntries(["name", "subject", "body", "priority", "category"].map((k) => [k, str(fd, k)]));
  const r = await saveTemplate(s.workspaceId, values as never);
  if ("error" in r) return { error: r.error, values };
  revalidatePath("/app", "layout");
  return { ok: true, message: `Template “${values.name}” saved.` };
}

export async function deleteTemplateAction(fd: FormData) {
  const s = await settingsAdmin();
  if (!s) return;
  await deleteTemplate(s.workspaceId, str(fd, "id"));
  revalidatePath("/app", "layout");
}
