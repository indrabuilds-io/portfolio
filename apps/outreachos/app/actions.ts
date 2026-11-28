"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth.ts";
import { addSource, deleteSource, importFeed, setTerms } from "@/lib/sources.ts";
import { addReply, approveDraft, deleteReply, generateDraft, saveDraft, saveOffer, savePrepNotes } from "@/lib/assist-data.ts";
import { addContact, addReminder, deleteContact, deleteReminder, moveStage, toggleReminder } from "@/lib/pipeline-data.ts";
import { STAGE_LABEL, isStage } from "@/lib/pipeline.ts";
import {
  addJob, addSkill, confirmEligibility, deleteJob, deleteProject, deleteSkill, importCsv, saveProfile, saveProject, updateSkill,
} from "@/lib/data.ts";
import { bulkIds, bulkMessage } from "@p10/core/views-rules.ts";
import { saveCompany, setDailyLimit } from "@/lib/g15.ts";
import { setPostedOn } from "@/lib/data.ts";
import { addRound, deleteRound, savePractice, setRoundOutcome } from "@/lib/assist-data.ts";

type FormState = { error?: string; ok?: boolean; message?: string; values?: Record<string, string>; link?: string } | undefined;
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
const refresh = () => revalidatePath("/app", "layout");
const pick = (fd: FormData, keys: string[]) => Object.fromEntries(keys.map((k) => [k, str(fd, k)]));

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

// ---------- Jobs ----------
const JOB_FIELDS = ["title", "company", "location", "salary", "description", "source_url"];

export async function addJobAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = pick(fd, JOB_FIELDS);
  const r = await addJob(s.workspaceId, values as never, str(fd, "mode") === "manual" ? "manual" : "paste");
  if ("error" in r) return { error: r.error, values, link: "duplicateId" in r && r.duplicateId ? `/app/jobs/${r.duplicateId}` : undefined };
  refresh();
  redirect(`/app/jobs/${r.id}`);
}

export async function importCsvAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) return { error: "Choose a CSV file." };
  if (f.size > 3_000_000) return { error: "The file is too large (3 MB at most)." };
  const r = await importCsv(s.workspaceId, await f.text());
  if ("error" in r) return { error: r.error };
  refresh();
  const parts = [`Imported ${r.added} job${r.added === 1 ? "" : "s"}.`];
  if (r.duplicates) parts.push(`${r.duplicates} already saved, skipped.`);
  if (r.skipped.length) parts.push(`Row${r.skipped.length === 1 ? "" : "s"} ${r.skipped.slice(0, 8).join(", ")} had no title or company.`);
  return { ok: true, message: parts.join(" ") };
}

export async function deleteJobAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteJob(s.workspaceId, str(fd, "id"));
  refresh();
  redirect("/app");
}

// ---------- Profile ----------
export async function saveProfileAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = pick(fd, ["name", "headline", "location", "timezone", "years_experience", "github_url", "portfolio_url", "summary"]);
  const r = await saveProfile(s.workspaceId, values);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

export async function addSkillAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = pick(fd, ["name", "level", "evidence"]);
  const r = await addSkill(s.workspaceId, values as never);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

export async function updateSkillAction(fd: FormData) {
  const s = await auth.requireEditor();
  await updateSkill(s.workspaceId, str(fd, "id"), { level: str(fd, "level"), evidence: str(fd, "evidence") });
  refresh();
}

export async function deleteSkillAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteSkill(s.workspaceId, str(fd, "id"));
  refresh();
}

export async function saveProjectAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = pick(fd, ["id", "name", "description", "live_url", "github_url", "tech"]);
  const r = await saveProject(s.workspaceId, { ...values, id: values.id || undefined } as never);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

export async function deleteProjectAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteProject(s.workspaceId, str(fd, "id"));
  refresh();
}

// ---------- Eligibility ----------
export async function confirmEligibilityAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await confirmEligibility(s.workspaceId, str(fd, "id"), str(fd, "answer"), str(fd, "note"));
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

// ---------- Pipeline, reminders, contacts ----------
export async function moveStageAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const to = str(fd, "stage");
  const r = await moveStage(s.workspaceId, str(fd, "id"), to, str(fd, "note"));
  if ("error" in r) return { error: r.error };
  refresh();
  const label = isStage(to) ? STAGE_LABEL[to] : to;
  return { ok: true, message: r.reminder ? `Moved to ${label}. Reminder added: “${r.reminder.text}” on ${new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(r.reminder.due))}.` : `Moved to ${label}.` };
}

export async function addReminderAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = pick(fd, ["text", "due"]);
  const r = await addReminder(s.workspaceId, { jobId: str(fd, "jobId"), text: values.text!, due: values.due! });
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

export async function toggleReminderAction(fd: FormData) {
  const s = await auth.requireEditor();
  await toggleReminder(s.workspaceId, str(fd, "id"));
  refresh();
}

export async function deleteReminderAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteReminder(s.workspaceId, str(fd, "id"));
  refresh();
}

export async function addContactAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = pick(fd, ["name", "role", "company", "email", "link", "notes"]);
  const r = await addContact(s.workspaceId, { ...(values as Record<string, string>), jobId: str(fd, "jobId") } as never);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

export async function deleteContactAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteContact(s.workspaceId, str(fd, "id"));
  refresh();
}

// ---------- Drafts, replies, prep, offers ----------
export async function generateDraftAction(fd: FormData) {
  const s = await auth.requireEditor();
  await generateDraft(s.workspaceId, str(fd, "jobId"), str(fd, "kind"));
  refresh();
}

export async function saveDraftAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await saveDraft(s.workspaceId, str(fd, "jobId"), str(fd, "kind"), str(fd, "body"));
  if ("error" in r) return { error: r.error, values: { body: str(fd, "body") } };
  refresh();
  return { ok: true, message: "Saved. Approve it again when you are happy with it." };
}

export async function approveDraftAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await approveDraft(s.workspaceId, str(fd, "jobId"), str(fd, "kind"));
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true, message: "Approved. Copy it and send it yourself." };
}

export async function addReplyAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await addReply(s.workspaceId, str(fd, "jobId"), str(fd, "body"));
  if ("error" in r) return { error: r.error, values: { body: str(fd, "body") } };
  refresh();
  return { ok: true };
}

export async function deleteReplyAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteReply(s.workspaceId, str(fd, "id"));
  refresh();
}

export async function savePrepAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  await savePrepNotes(s.workspaceId, str(fd, "jobId"), str(fd, "notes"));
  refresh();
  return { ok: true };
}

export async function saveOfferAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = pick(fd, ["amount", "currency", "period", "contract", "hours", "leave_days", "benefits", "deadline", "notes"]);
  const r = await saveOffer(s.workspaceId, str(fd, "jobId"), values);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

/** One-click suggestions from a sorted reply (the person clicks; nothing happens on its own). */
export async function quickMoveAction(fd: FormData) {
  const s = await auth.requireEditor();
  await moveStage(s.workspaceId, str(fd, "id"), str(fd, "stage"), str(fd, "note"));
  refresh();
}

export async function quickReminderAction(fd: FormData) {
  const s = await auth.requireEditor();
  await addReminder(s.workspaceId, { jobId: str(fd, "jobId"), text: str(fd, "text"), due: str(fd, "due") });
  refresh();
}

// ---------- Sources ----------
export async function addSourceAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = pick(fd, ["name", "url", "kind", "terms_note"]);
  const r = await addSource(s.workspaceId, { ...(values as Record<string, string>), terms_checked: fd.get("terms_checked") === "on" } as never);
  if ("error" in r) return { error: r.error, values: { ...values, terms_checked: fd.get("terms_checked") === "on" ? "on" : "" } };
  refresh();
  return { ok: true };
}

export async function setTermsAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await setTerms(s.workspaceId, str(fd, "id"), str(fd, "checked") === "yes", str(fd, "terms_note"));
  if ("error" in r) return { error: r.error, values: { terms_note: str(fd, "terms_note") } };
  refresh();
  return { ok: true };
}

export async function deleteSourceAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteSource(s.workspaceId, str(fd, "id"));
  refresh();
}

export async function importFeedAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) return { error: "Choose a feed file (.xml or .rss)." };
  if (f.size > 5_000_000) return { error: "The file is too large (5 MB at most)." };
  const r = await importFeed(s.workspaceId, str(fd, "sourceId"), await f.text());
  if ("error" in r) return { error: r.error };
  refresh();
  const parts = [`Imported ${r.added} job${r.added === 1 ? "" : "s"}.`];
  if (r.duplicates) parts.push(`${r.duplicates} already saved, skipped.`);
  if (r.noCompany) parts.push(`${r.noCompany} had no company in the title, skipped.`);
  return { ok: true, message: parts.join(" ") };
}

/** Bulk stage change on the job list, through moveStage (stage history, suggested follow-ups, closed reminders). */
export async function bulkJobsAction(_: { ok?: boolean; message?: string; error?: string } | undefined, fd: FormData) {
  const s = await auth.requireEditor();
  const ids = bulkIds(fd.getAll("ids"));
  const op = String(fd.get("op"));
  if (!["saved", "applied", "rejected"].includes(op)) return { error: "Unknown action." };
  if (!ids.length) return { error: "Select at least one job." };
  let done = 0;
  for (const id of ids) if ("ok" in (await moveStage(s.workspaceId, id, op, "Changed in bulk from the job list"))) done++;
  revalidatePath("/app", "layout");
  return { ok: true, message: bulkMessage(done, ids.length, ["job", "jobs"], `moved to ${op}`) };
}

// ---------- G15a: companies, posting date, daily limit ----------
type G15State = { error?: string; ok?: boolean; message?: string } | undefined;
export async function saveCompanyAction(_: G15State, fd: FormData): Promise<G15State> {
  const s = await auth.requireEditor();
  const r = await saveCompany(s.workspaceId, str(fd, "id"), { website: str(fd, "website"), background: str(fd, "background"), hiring: str(fd, "hiring"),
    verified: fd.get("verified") === "on", verify_note: str(fd, "verify_note") });
  if ("error" in r) return { error: r.error };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Saved." };
}
export async function setPostedOnAction(_: G15State, fd: FormData): Promise<G15State> {
  const s = await auth.requireEditor();
  const r = await setPostedOn(s.workspaceId, str(fd, "id"), str(fd, "posted"));
  if ("error" in r) return { error: r.error };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Saved." };
}
export async function setDailyLimitAction(_: G15State, fd: FormData): Promise<G15State> {
  const s = await auth.requireEditor();
  const r = await setDailyLimit(s.workspaceId, Number(str(fd, "limit")));
  if ("error" in r) return { error: r.error };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Saved." };
}

// ---------- G15b: rounds and practice ----------
export async function addRoundAction(_: G15State, fd: FormData): Promise<G15State> {
  const s = await auth.requireEditor();
  const r = await addRound(s.workspaceId, str(fd, "jobId"), { name: str(fd, "name"), kind: str(fd, "kind"), date: str(fd, "date"), notes: str(fd, "notes") });
  if ("error" in r) return { error: r.error };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Round added." };
}
export async function roundOutcomeAction(fd: FormData) {
  const s = await auth.requireEditor();
  await setRoundOutcome(s.workspaceId, str(fd, "id"), str(fd, "outcome"));
  revalidatePath("/app", "layout");
}
export async function deleteRoundAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteRound(s.workspaceId, str(fd, "id"));
  revalidatePath("/app", "layout");
}
export async function savePracticeAction(input: { jobId: string; question: string; seconds: number; limit: number; notes: string }) {
  const s = await auth.requireEditor();
  const r = await savePractice(s.workspaceId, String(input.jobId), { question: String(input.question), seconds: Number(input.seconds), limit: Number(input.limit), notes: String(input.notes ?? "") });
  revalidatePath("/app", "layout");
  return r;
}
