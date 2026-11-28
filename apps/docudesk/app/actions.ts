"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth.ts";
import { answerQuestion, type Answer } from "@/lib/ask.ts";
import { generateInsights } from "@/lib/insights.ts";
import { notify } from "@p10/core/notify.ts";
import {
  createFolder,
  createShare,
  deleteFolder,
  deleteForever,
  emptyTrash,
  restoreDocument,
  restoreVersion,
  revokeShare,
  setArchived,
  setFavorite,
  trashDocument,
  updateDocument,
  uploadDocument,
  uploadVersion,
  saveFactAsField,
  setFolderRestricted,
  setTrashDays,
} from "@/lib/docs.ts";
import { bulkIds, bulkMessage } from "@p10/core/views-rules.ts";

type FormState = { error?: string; values?: Record<string, string> } | undefined;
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

// ---------- Documents ----------
export type UploadResult = { ok: number; errors: string[] };

export async function uploadAction(fd: FormData): Promise<UploadResult> {
  const s = await auth.requireEditor();
  const folder = str(fd, "folder") || null;
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 10);
  const out: UploadResult = { ok: 0, errors: [] };
  for (const f of files) {
    const r = await uploadDocument(s.workspaceId, s.userId, { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }, folder);
    if ("error" in r) out.errors.push(`${f.name}: ${r.error}`);
    else out.ok++;
  }
  if (out.ok) await notify(auth.app, s.workspaceId, { to: "all", except: s.userId, kind: "upload", href: "/app", dedupe: "upload",
    body: `${s.name} uploaded ${out.ok === 1 ? `“${files.find((f) => !out.errors.some((e) => e.startsWith(f.name)))?.name ?? "a document"}”` : `${out.ok} documents`}.` });
  revalidatePath("/app", "layout");
  return out;
}

export async function updateDocAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await updateDocument(s.workspaceId, s.userId, str(fd, "id"), {
    title: str(fd, "title"),
    folder: str(fd, "folder") || null,
    tags: str(fd, "tags").split(","),
    meta: str(fd, "meta"),
  });
  if ("error" in r) return { error: r.error };
  revalidatePath("/app", "layout");
  return {};
}

/** "Delete" moves to the trash; the document can be restored for 30 days. */
export async function deleteDocAction(fd: FormData) {
  const s = await auth.requireEditor();
  await trashDocument(s.workspaceId, s.userId, str(fd, "id"));
  revalidatePath("/app", "layout");
  redirect("/app?moved=trash");
}

export async function restoreDocAction(fd: FormData) {
  const s = await auth.requireEditor();
  await restoreDocument(s.workspaceId, s.userId, str(fd, "id"));
  revalidatePath("/app", "layout");
}

export async function deleteForeverAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteForever(s.workspaceId, s.userId, str(fd, "id"));
  revalidatePath("/app", "layout");
  redirect("/app?view=trash");
}

export async function newVersionAction(_: FormState, fd: FormData): Promise<FormState & { ok?: boolean }> {
  const s = await auth.requireEditor();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the new file first.", values: { note: str(fd, "note") } };
  const r = await uploadVersion(s.workspaceId, s.userId, str(fd, "id"), { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }, str(fd, "note"));
  if ("error" in r) return { error: r.error, values: { note: str(fd, "note") } };
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function restoreVersionAction(fd: FormData) {
  const s = await auth.requireEditor();
  await restoreVersion(s.workspaceId, s.userId, str(fd, "id"), Number(str(fd, "version")));
  revalidatePath("/app", "layout");
}

export async function shareAction(fd: FormData) {
  const s = await auth.requireEditor();
  await createShare(s.workspaceId, s.userId, str(fd, "id"), Number(str(fd, "days")));
  revalidatePath("/app", "layout");
}

export async function revokeShareAction(fd: FormData) {
  const s = await auth.requireEditor();
  await revokeShare(s.workspaceId, s.userId, str(fd, "token"));
  revalidatePath("/app", "layout");
}

export async function emptyTrashAction() {
  const s = await auth.requireEditor();
  await emptyTrash(s.workspaceId, s.userId);
  revalidatePath("/app", "layout");
}

export async function archiveAction(fd: FormData) {
  const s = await auth.requireEditor();
  await setArchived(s.workspaceId, s.userId, str(fd, "id"), str(fd, "archived") === "1");
  revalidatePath("/app", "layout");
}

/** Star or unstar. Called with the exact new state, so a quick double click cannot flip it the wrong way. */
export async function favoriteAction(id: string, on: boolean) {
  const s = await auth.requireEditor();
  const r = await setFavorite(s.workspaceId, s.userId, String(id), on === true);
  revalidatePath("/app", "layout");
  return "error" in r ? { error: r.error } : { ok: true as const };
}

export async function createFolderAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await createFolder(s.workspaceId, s.userId, str(fd, "folderName"));
  if ("error" in r) return { error: r.error, values: { folderName: str(fd, "folderName") } };
  revalidatePath("/app", "layout");
  redirect(`/app?folder=${r.id}`);
}

export async function deleteFolderAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteFolder(s.workspaceId, str(fd, "id"));
  revalidatePath("/app", "layout");
  redirect("/app");
}

// ---------- Insights ----------
export async function insightsAction(id: string) {
  const s = await auth.requireEditor();
  return generateInsights(s.workspaceId, String(id));
}

// ---------- Ask ----------
export async function askAction(question: string): Promise<Answer> {
  const s = await auth.requireEditor();
  return answerQuestion(s.workspaceId, question);
}

/** Bulk actions on the documents list: each document goes through the same function as its own button. */
export async function bulkDocsAction(_: { ok?: boolean; message?: string; error?: string } | undefined, fd: FormData) {
  const s = await auth.requireEditor();
  const ids = bulkIds(fd.getAll("ids"));
  const op = String(fd.get("op"));
  if (!ids.length) return { error: "Select at least one document." };
  const run = { trash: (id: string) => trashDocument(s.workspaceId, s.userId, id), restore: (id: string) => restoreDocument(s.workspaceId, s.userId, id),
    archive: (id: string) => setArchived(s.workspaceId, s.userId, id, true), unarchive: (id: string) => setArchived(s.workspaceId, s.userId, id, false) }[op];
  const what = { trash: "moved to the trash", restore: "restored", archive: "archived", unarchive: "unarchived" }[op];
  if (!run || !what) return { error: "Unknown action." };
  let done = 0;
  for (const id of ids) if ("ok" in (await run(id))) done++;
  revalidatePath("/app", "layout");
  return { ok: true, message: bulkMessage(done, ids.length, ["document", "documents"], what) };
}

// ---------- G5: folder access, trash retention, facts → fields ----------
/** Owners and admins only (checked again in setFolderRestricted). */
export async function setFolderAccessAction(fd: FormData) {
  const s = await auth.requireEditor();
  await setFolderRestricted(s.workspaceId, s.userId, str(fd, "id"), str(fd, "restricted") === "1");
  revalidatePath("/app", "layout");
}

export async function setTrashDaysAction(fd: FormData) {
  const s = await auth.requireEditor();
  if (s.role !== "owner" && s.role !== "admin") return;
  await setTrashDays(s.workspaceId, s.userId, Number(str(fd, "days")));
  revalidatePath("/app", "layout");
}

export async function saveFactAction(id: string, label: string, value: string) {
  const s = await auth.requireEditor();
  const r = await saveFactAsField(s.workspaceId, s.userId, String(id), String(label), String(value));
  revalidatePath(`/app/doc/${id}`);
  return r;
}
