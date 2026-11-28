"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth.ts";
import { describe, isStep, type Step } from "@/lib/clean.ts";
import { cleaned, createDataset, deleteDataset, getDataset, readUpload, renameDataset, setSteps } from "@/lib/datasets.ts";
import { deleteRecipe, getRecipe, saveRecipe } from "@/lib/recipes.ts";
import { fitRecipe } from "@/lib/quality.ts";
import { notify } from "@p10/core/notify.ts";
import { historyEntry, logHistory, savePart } from "@/lib/g11.ts";
import { readMappingForm } from "@/lib/g11-rules.ts";

/** Writes a history line with the recipe as it now is (G11). */
async function track(ws: string, user: string, id: string, kind: string, detail: string) {
  const d = await getDataset(ws, id);
  if (d) await logHistory(ws, id, user, kind, detail, d.steps, cleaned(d).table.rows.length);
}

type FormState = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
const refresh = () => revalidatePath("/app", "layout");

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

// ---------- Datasets ----------
export async function uploadAction(fd: FormData): Promise<{ error?: string; id?: string }> {
  const s = await auth.requireEditor();
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) return { error: "Please choose a file." };
  const t = readUpload(f.name, new Uint8Array(await f.arrayBuffer()));
  if ("error" in t) return { error: t.error };
  const id = await createDataset(s.workspaceId, f.name, t);
  await track(s.workspaceId, s.name, id, "upload", `${f.name.slice(0, 120)} · ${t.rows.length.toLocaleString("en")} rows, ${t.headers.length} columns`);
  await notify(auth.app, s.workspaceId, { to: "all", except: s.userId, kind: "upload", href: `/app/d/${id}`, body: `${s.name} uploaded “${f.name.slice(0, 120)}”.` });
  refresh();
  return { id };
}

async function editSteps(id: string, fn: (steps: Step[]) => Step[] | null, log?: { kind: string; detail: (before: Step[]) => string }) {
  const s = await auth.requireEditor();
  const d = await getDataset(s.workspaceId, id);
  if (!d) return { error: "Dataset not found." };
  const next = fn(d.steps);
  if (!next) return { error: "That change is not valid." };
  const r = await setSteps(s.workspaceId, id, next);
  if ("ok" in r && log) await track(s.workspaceId, s.name, id, log.kind, log.detail(d.steps));
  refresh();
  return r;
}

// ---------- G11: chunked upload, mapping, history ----------
export async function uploadPartAction(fd: FormData): Promise<{ error?: string; id?: string; received?: number }> {
  const s = await auth.requireEditor();
  const part = fd.get("part");
  const name = str(fd, "name").slice(0, 120);
  if (!(part instanceof Blob) || part.size === 0 || part.size > 1024 * 1024) return { error: "Bad upload part." };
  const r = await savePart(s.workspaceId, str(fd, "uploadId"), Number(str(fd, "idx")), Number(str(fd, "total")), new Uint8Array(await part.arrayBuffer()));
  if ("error" in r) return { error: r.error };
  if (!r.done) return { received: r.received };
  const t = readUpload(name, r.bytes);
  if ("error" in t) return { error: t.error };
  const id = await createDataset(s.workspaceId, name, t);
  await track(s.workspaceId, s.name, id, "upload", `${name} · ${t.rows.length.toLocaleString("en")} rows, ${t.headers.length} columns (${(r.bytes.byteLength / 1024 / 1024).toFixed(1)} MB in parts)`);
  await notify(auth.app, s.workspaceId, { to: "all", except: s.userId, kind: "upload", href: `/app/d/${id}`, body: `${s.name} uploaded “${name}”.` });
  refresh();
  return { id };
}

export async function mapColumnsAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const id = str(fd, "id");
  const d = await getDataset(s.workspaceId, id);
  if (!d) return { error: "Dataset not found." };
  const form = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const r = readMappingForm(form, cleaned(d).table.headers);
  if ("error" in r) return { error: r.error, values: form };
  const step: Step = { op: "map", cols: r.cols };
  const done = await editSteps(id, (steps) => [...steps, step], { kind: "map", detail: () => describe(step) });
  if ("error" in done) return { error: done.error, values: form };
  redirect(`/app/d/${id}`);
}

/** Puts the recipe back to how it was at a history entry. The original file is untouched, so nothing is lost: this is logged too. */
export async function restoreAction(fd: FormData) {
  const s = await auth.requireEditor();
  const id = str(fd, "id");
  const h = await historyEntry(s.workspaceId, id, Number(str(fd, "entry")));
  if (!h) redirect(`/app/d/${id}/history`);
  const when = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(h.created_at));
  await editSteps(id, () => h.steps, { kind: "restore", detail: () => `Back to ${h.steps.length} step${h.steps.length === 1 ? "" : "s"} as at ${when} UTC` });
  redirect(`/app/d/${id}/history?restored=1`);
}

/** Adds a step. The step arrives as JSON and is fully validated on the server. */
export async function addStepAction(id: string, step: unknown) {
  if (!isStep(step)) return { error: "That change is not valid." };
  return editSteps(id, (steps) => [...steps, step], { kind: "step", detail: () => describe(step) });
}

export async function addStepFormAction(_: FormState, fd: FormData): Promise<FormState> {
  let step: unknown;
  try {
    step = JSON.parse(str(fd, "step"));
  } catch {
    return { error: "That change is not valid." };
  }
  const r = await addStepAction(str(fd, "id"), step);
  return "error" in r ? { error: r.error } : { ok: true };
}

export async function removeStepAction(fd: FormData) {
  const i = Number(str(fd, "index"));
  await editSteps(str(fd, "id"), (steps) => (Number.isInteger(i) && i >= 0 && i < steps.length ? steps.filter((_, j) => j !== i) : null),
    { kind: "undo", detail: (before) => (before[i] ? `Removed step ${i + 1}: ${describe(before[i]!)}` : "") });
}

export async function clearStepsAction(fd: FormData) {
  await editSteps(str(fd, "id"), () => [], { kind: "clear", detail: (before) => `Removed all ${before.length} steps` });
}

export async function renameAction(fd: FormData) {
  const s = await auth.requireEditor();
  await renameDataset(s.workspaceId, str(fd, "id"), str(fd, "datasetName"));
  if (str(fd, "datasetName").trim()) await track(s.workspaceId, s.name, str(fd, "id"), "rename", `Now called “${str(fd, "datasetName").trim().slice(0, 80)}”`);
  refresh();
}

export async function deleteAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteDataset(s.workspaceId, str(fd, "id"));
  refresh();
  redirect("/app");
}

// ---------- Preview, recipes ----------
/** Applies the step the preview showed. */
export async function applyPreviewAction(fd: FormData) {
  const id = str(fd, "id");
  let step: unknown;
  try { step = JSON.parse(str(fd, "step")); } catch { step = null; }
  const r = await addStepAction(id, step);
  redirect(`/app/d/${id}${"error" in r && r.error ? "?err=1" : ""}`);
}

export async function saveRecipeAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const d = await getDataset(s.workspaceId, str(fd, "id"));
  if (!d) return { error: "Dataset not found." };
  const r = await saveRecipe(s.workspaceId, str(fd, "recipeName"), d.steps, d.headers);
  if ("error" in r) return { error: r.error, values: { recipeName: str(fd, "recipeName") } };
  refresh();
  return { ok: true };
}

export async function applyRecipeAction(fd: FormData) {
  const s = await auth.requireEditor();
  const id = str(fd, "id");
  const [d, rec] = await Promise.all([getDataset(s.workspaceId, id), getRecipe(s.workspaceId, str(fd, "recipe"))]);
  if (!d || !rec) redirect(`/app/d/${id}`);
  const fit = fitRecipe(rec.steps, d.headers);
  await setSteps(s.workspaceId, id, [...d.steps, ...fit.steps].slice(0, 100));
  await track(s.workspaceId, s.name, id, "recipe", `“${rec.name}”: ${fit.steps.length} steps added${fit.skipped.length ? `, ${fit.skipped.length} skipped (columns missing)` : ""}`);
  refresh();
  redirect(`/app/d/${id}`);
}

export async function deleteRecipeAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteRecipe(s.workspaceId, str(fd, "recipe"));
  refresh();
}
