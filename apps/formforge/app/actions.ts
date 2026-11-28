"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { allow, clientIp } from "@p10/core/limit.ts";
import { auth } from "@/lib/auth.ts";
import {
  createForm,
  deleteForm,
  deleteSubmission,
  duplicateForm,
  regenerateLink,
  saveDesign,
  setStatus,
  submit,
} from "@/lib/forms.ts";
import { summarizeField } from "@/lib/summary.ts";
import { deliverWebhook, rotateSecret, setNotify, setRetention, setWebhook } from "@/lib/settings.ts";
import { createFromDesign, formByToken, getForm } from "@/lib/forms.ts";
import { deleteGroup, saveGroup, setAccess, unlock } from "@/lib/g14.ts";
import { addRoute, assignResponse, deleteRoute, moveResponse, setTags } from "@/lib/g14b.ts";
import { draftForm, improveWithAi } from "@/lib/ai-forms.ts";

type FormState = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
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

// ---------- Builder ----------
export async function createFormAction(fd: FormData) {
  const s = await auth.requireEditor();
  const id = await createForm(s.workspaceId, str(fd, "template"));
  refresh();
  redirect(`/app/f/${id}`);
}

export type SaveResult = { ok: true; version: string } | { error: string };

export async function saveDesignAction(formId: string, design: { title: string; description: string; thankYou: string; fields: unknown; version: string }): Promise<SaveResult> {
  const s = await auth.requireEditor();
  if (JSON.stringify(design ?? {}).length > 200_000) return { error: "This form is too big to save." };
  const r = await saveDesign(s.workspaceId, formId, {
    title: String(design?.title ?? ""), description: String(design?.description ?? ""), thankYou: String(design?.thankYou ?? ""),
    fields: design?.fields, version: String(design?.version ?? ""),
  });
  if (!("version" in r)) return { error: r.error ?? "Could not save." };
  refresh();
  return { ok: true, version: r.version };
}

export async function statusAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await setStatus(s.workspaceId, str(fd, "formId"), str(fd, "status"));
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

export async function regenerateLinkAction(fd: FormData) {
  const s = await auth.requireEditor();
  await regenerateLink(s.workspaceId, str(fd, "formId"));
  refresh();
}

export async function duplicateAction(fd: FormData) {
  const s = await auth.requireEditor();
  const id = await duplicateForm(s.workspaceId, str(fd, "formId"));
  refresh();
  if (id) redirect(`/app/f/${id}`);
}

export async function deleteFormAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteForm(s.workspaceId, str(fd, "formId"));
  refresh();
  redirect("/app");
}

export async function deleteSubmissionAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteSubmission(s.workspaceId, str(fd, "submissionId"));
  refresh();
}

// ---------- Public form ----------
export type PublicState =
  | { ok: true; thankYou: string }
  | { error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string[]> }
  | undefined;

/** Answers arrive as q_<fieldId> (prefix so no answer name can clash with the form's own fields). */
export async function publicSubmitAction(_: PublicState, fd: FormData): Promise<PublicState> {
  const raw: Record<string, string[]> = {};
  const uploads: Record<string, { name: string; bytes: Uint8Array }> = {};
  for (const key of new Set(fd.keys())) {
    if (!key.startsWith("q_")) continue;
    const id = key.slice(2);
    const file = fd.getAll(key).find((v): v is File => v instanceof File && v.size > 0);
    if (file) {
      if (file.size > 4 * 1024 * 1024) return { error: "Please check the highlighted questions.", fieldErrors: { [id]: "Files can be up to 4 MB." }, values: raw };
      uploads[id] = { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
      raw[id] = [file.name];
      continue;
    }
    raw[id] = fd.getAll(key).filter((v): v is string => typeof v === "string").slice(0, 30).map((v) => v.slice(0, 6000));
  }
  if (str(fd, "website")) return { ok: true, thankYou: "Thanks! Your answers were sent." }; // honeypot
  if (!allow(`submit:${await clientIp()}`, 10, 10 * 60_000)) return { error: "Too many answers from your network. Please wait a few minutes.", values: raw };
  const r = await submit(str(fd, "token"), raw, uploads);
  if ("fieldErrors" in r) return { error: "Please check the highlighted questions.", fieldErrors: r.fieldErrors, values: raw };
  if ("error" in r) return { error: r.error, values: raw };
  // No revalidate here: it would draw the public page again and count a second view.
  return { ok: true, thankYou: r.thankYou };
}

// ---------- AI summary ----------
export async function summarizeAction(formId: string, fieldId: string) {
  const s = await auth.requireEditor();
  return summarizeField(s.workspaceId, String(formId), String(fieldId));
}

// ---------- Delivery settings ----------
export async function deliverySettingsAction(_: FormState, fd: FormData): Promise<FormState & { message?: string }> {
  const s = await auth.requireEditor();
  const formId = str(fd, "formId");
  const intent = str(fd, "intent");
  let r: { ok?: true; message?: string; error?: string };
  if (intent === "webhook") r = await setWebhook(s.workspaceId, formId, str(fd, "url"));
  else if (intent === "secret") { await rotateSecret(s.workspaceId, formId); r = { ok: true, message: "New secret made. Update your receiver." }; }
  else if (intent === "test") {
    const f = await getForm(s.workspaceId, formId);
    if (!f?.webhook_url) r = { error: "Save a webhook address first." };
    else { const d = await deliverWebhook(f, null); r = d.ok ? { ok: true, message: `Test delivered (${d.status})` } : { error: `Test failed: ${d.error}` }; }
  } else if (intent === "notify") r = await setNotify(s.workspaceId, formId, str(fd, "emails"));
  else if (intent === "retention") r = await setRetention(s.workspaceId, formId, Number(str(fd, "days")));
  else r = { error: "Unknown setting." };
  if (r.error) return { error: r.error, values: { [intent]: str(fd, intent === "webhook" ? "url" : "emails") } };
  refresh();
  return { ok: true, message: r.message };
}

// ---------- AI: form from a description, better wording ----------
export async function describeFormAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const text = str(fd, "describe");
  const r = await draftForm(s.workspaceId, text);
  if ("error" in r) return { error: r.error, values: { describe: text } };
  const made = await createFromDesign(s.workspaceId, r.design);
  if ("error" in made) return { error: made.error, values: { describe: text } };
  refresh();
  redirect(`/app/f/${made.id}?made=${r.source}`);
}

export async function improveQuestionAction(label: string, type: string) {
  const s = await auth.requireEditor();
  return improveWithAi(s.workspaceId, String(label).slice(0, 300), String(type));
}

// ---------- G14a: private forms and reusable groups ----------
export async function accessAction(_: { error?: string; message?: string } | undefined, fd: FormData) {
  const s = await auth.requireEditor();
  const r = await setAccess(s.workspaceId, str(fd, "formId"), { access: str(fd, "access"), password: str(fd, "password") });
  if ("error" in r) return { error: r.error };
  refresh();
  return { message: "Saved" };
}

/** Public: the password for a private form link. */
export async function unlockAction(_: { error?: string } | undefined, fd: FormData) {
  const f = await formByToken(str(fd, "token"));
  if (!f) return { error: "This form link is no longer valid." };
  const r = await unlock(f, str(fd, "password"));
  if ("error" in r) return { error: r.error };
  redirect(`/f/${f.token}`);
}

export async function saveGroupAction(name: string, fields: unknown) {
  const s = await auth.requireEditor();
  const r = await saveGroup(s.workspaceId, name, fields);
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true as const, count: r.count };
}

export async function deleteGroupAction(id: string) {
  const s = await auth.requireEditor();
  await deleteGroup(s.workspaceId, id);
  refresh();
  return { ok: true as const };
}

// ---------- G14b: routing rules, response pipeline, tags ----------
type Small = { error?: string; message?: string } | undefined;

export async function routeAddAction(_: Small, fd: FormData): Promise<Small> {
  const s = await auth.requireEditor();
  const r = await addRoute(s.workspaceId, str(fd, "formId"), {
    field: str(fd, "field"), op: str(fd, "op"), value: str(fd, "value"), assignTo: str(fd, "assignTo"), tag: str(fd, "tag"), approval: fd.get("approval") === "on",
  });
  if ("error" in r) return { error: r.error };
  refresh();
  return { message: "Rule added. It applies to new answers." };
}

export async function routeDeleteAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteRoute(s.workspaceId, str(fd, "routeId"));
  refresh();
}

export async function responseMoveAction(_: Small, fd: FormData): Promise<Small> {
  const s = await auth.requireEditor();
  const r = await moveResponse(s.workspaceId, { userId: s.userId, name: s.name, role: s.role }, str(fd, "id"), str(fd, "move"), str(fd, "note"));
  if ("error" in r) return { error: r.error };
  refresh();
  return { message: "Updated" };
}

export async function responseAssignAction(_: Small, fd: FormData): Promise<Small> {
  const s = await auth.requireEditor();
  const r = await assignResponse(s.workspaceId, { userId: s.userId, name: s.name, role: s.role }, str(fd, "id"), str(fd, "assignee"));
  if ("error" in r) return { error: r.error };
  refresh();
  return { message: r.changed ? "Assigned" : "No change" };
}

export async function responseTagsAction(_: Small, fd: FormData): Promise<Small> {
  const s = await auth.requireEditor();
  const r = await setTags(s.workspaceId, { userId: s.userId, name: s.name, role: s.role }, str(fd, "id"), str(fd, "tags"));
  if ("error" in r) return { error: r.error };
  refresh();
  return { message: r.changed ? "Tags saved" : "No change" };
}
