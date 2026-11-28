"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { allow, clientIp } from "@p10/core/limit.ts";
import { auth } from "@/lib/auth.ts";
import {
  addComment,
  addFiles,
  createBug,
  createProject,
  currentAssignee,
  getBug,
  moveBug,
  projectByToken,
  regenerateReportLink,
  updateBugMeta,
  type Upload,
} from "@/lib/bugs.ts";
import { triageBug } from "@/lib/triage.ts";
import { createRelease, markReleased } from "@/lib/releases.ts";
import { aiReportCheck, checkInput } from "@/lib/report-ai.ts";
import { questionsComment, reportGaps } from "@/lib/report-check.ts";
import { notify } from "@p10/core/notify.ts";
import { bulkIds, bulkMessage } from "@p10/core/views-rules.ts";
import { sql } from "@p10/core/db.ts";
import { deleteTemplate, saveTemplate } from "@/lib/g13.ts";

type FormState = { error?: string; ok?: boolean; message?: string; values?: Record<string, string> } | undefined;
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
const refresh = () => revalidatePath("/", "layout");
async function uploadsOf(fd: FormData): Promise<Upload[]> {
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  return Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
}
const BUG_FIELDS = ["projectId", "title", "description", "steps", "expected", "actual", "environment", "priority", "assigneeId", "severity", "labels", "foundIn", "pageUrl"] as const;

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

// ---------- Team ----------
export async function createBugAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = Object.fromEntries(BUG_FIELDS.map((k) => [k, str(fd, k)]));
  const r = await createBug(
    s.workspaceId,
    {
      projectId: values.projectId!, title: values.title!, description: values.description!, steps: values.steps!,
      expected: values.expected!, actual: values.actual!, environment: values.environment!, priority: values.priority!,
      assigneeId: values.assigneeId!, reporterName: s.name, reporterEmail: s.email, fromForm: false,
      severity: values.severity!, labels: values.labels!, foundIn: values.foundIn!,
      pageUrl: values.pageUrl!, consoleLog: str(fd, "consoleLog"), networkLog: str(fd, "networkLog"),
    },
    await uploadsOf(fd),
  );
  if ("error" in r) return { error: r.error, values };
  refresh();
  redirect(`/app/b/${r.ref}`);
}

export async function moveAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = { comment: str(fd, "comment"), resolution: str(fd, "resolution"), duplicate: str(fd, "duplicate") };
  const r = await moveBug(s.workspaceId, { id: s.userId, name: s.name }, {
    bugId: str(fd, "bugId"), move: str(fd, "move"), comment: values.comment, resolution: values.resolution, duplicateRef: values.duplicate,
  });
  if ("error" in r) return { error: r.error, values: { ...values, move: str(fd, "move") } };
  refresh();
  return { ok: true };
}

export async function metaAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await updateBugMeta(s.workspaceId, s.name, {
    bugId: str(fd, "bugId"), assigneeId: str(fd, "assigneeId"), priority: str(fd, "priority"),
    severity: str(fd, "severity"), labels: str(fd, "labels"), foundIn: str(fd, "foundIn"), fixedIn: str(fd, "fixedIn"), regression: fd.get("regression") === "on",
  });
  if ("error" in r) return { error: r.error, values: { labels: str(fd, "labels") } };
  refresh();
  return { ok: true, message: r.changed ? "Saved" : "No changes" };
}

export async function commentAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await addComment(s.workspaceId, s.name, str(fd, "bugId"), str(fd, "body"));
  if ("error" in r) return { error: r.error, values: { body: str(fd, "body") } };
  refresh();
  return { ok: true };
}

export async function attachAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await addFiles(s.workspaceId, s.name, str(fd, "bugId"), await uploadsOf(fd));
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true, message: `${r.ok} file${r.ok === 1 ? "" : "s"} attached` };
}

export async function createProjectAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = { name: str(fd, "name"), key: str(fd, "key") };
  const r = await createProject(s.workspaceId, { ...values, color: str(fd, "color") });
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true, message: `Project ${r.key} created` };
}

export async function regenerateLinkAction(fd: FormData) {
  const s = await auth.requireEditor();
  await regenerateReportLink(s.workspaceId, str(fd, "projectId"));
  refresh();
}

// ---------- Public report form (no account; secret link per project) ----------
export async function publicReportAction(_: FormState, fd: FormData): Promise<FormState> {
  const values = {
    name: str(fd, "name"), email: str(fd, "email"), title: str(fd, "title"), description: str(fd, "description"),
    steps: str(fd, "steps"), environment: str(fd, "environment"), pageUrl: str(fd, "pageUrl"),
    expected: str(fd, "expected"), actual: str(fd, "actual"), consoleLog: str(fd, "consoleLog"), networkLog: str(fd, "networkLog"),
  };
  // Honeypot: real people never see or fill this field.
  if (str(fd, "website")) return { ok: true, message: "Thanks! Your report was received." };
  if (!allow(`report:${await clientIp()}`, 8, 10 * 60_000)) return { error: "Too many reports from your network. Please wait a few minutes.", values };
  const p = await projectByToken(str(fd, "token"));
  if (!p) return { error: "This report link is no longer valid.", values };
  if (!values.name.trim()) return { error: "Please tell us your name.", values };
  if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) return { error: "Please enter a valid email, or leave it empty.", values };
  const r = await createBug(
    p.workspace_id,
    {
      projectId: p.id, title: values.title, description: values.description, steps: values.steps, expected: values.expected, actual: values.actual,
      environment: values.environment, priority: "medium", assigneeId: "", reporterName: values.name, reporterEmail: values.email, fromForm: true,
      pageUrl: values.pageUrl, consoleLog: values.consoleLog, networkLog: values.networkLog,
    },
    (await uploadsOf(fd)).slice(0, 3),
  );
  if ("error" in r) return { error: r.error, values };
  await notify(auth.app, p.workspace_id, { to: "all", kind: "public_report", href: `/app/b/${r.ref}`, body: `New report ${r.ref} from the public form: “${values.title.trim().slice(0, 120)}”.` });
  refresh();
  return { ok: true, message: `Thanks! Your report ${r.ref} was received. The team will look at it soon.` };
}

// ---------- AI triage ----------
export async function triageAction(bugId: string) {
  const s = await auth.requireEditor();
  return triageBug(s.workspaceId, String(bugId));
}

/** Applies a suggested priority, keeping the current assignee. */
export async function applyPriorityAction(bugId: string, priority: string) {
  const s = await auth.requireEditor();
  const current = await currentAssignee(s.workspaceId, String(bugId));
  if (current === undefined) return { error: "Bug not found." };
  const r = await updateBugMeta(s.workspaceId, s.name, { bugId: String(bugId), assigneeId: current ?? "", priority: String(priority) });
  refresh();
  return r;
}

// ---------- Releases ----------
export async function createReleaseAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = { projectId: str(fd, "projectId"), version: str(fd, "version"), releasedOn: str(fd, "releasedOn") };
  const r = await createRelease(s.workspaceId, values);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true, message: `${r.label} added` };
}

export async function markReleasedAction(fd: FormData) {
  const s = await auth.requireEditor();
  await markReleased(s.workspaceId, str(fd, "id"));
  refresh();
}

// ---------- Report check ----------
/** Posts the built-in questions as a comment, so the reporter (or a teammate) can answer them. */
export async function askReporterAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const b = await checkInput(s.workspaceId, str(fd, "bugId"));
  if (!b) return { error: "Bug not found." };
  const extra = fd.getAll("extra").filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 4);
  const text = questionsComment([...reportGaps(b), ...extra.map((q, i) => ({ key: `ai${i}`, problem: "", ask: q.trim().slice(0, 200) }))]);
  if (!text) return { error: "Nothing is missing from this report." };
  const r = await addComment(s.workspaceId, s.name, b.id, text);
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true, message: "Questions added as a comment" };
}

export async function aiReportCheckAction(bugId: string) {
  const s = await auth.requireEditor();
  return aiReportCheck(s.workspaceId, String(bugId));
}

/** Bulk actions on the bug list, through updateBugMeta (events and assignment notifications, like the bug's own form). */
export async function bulkBugsAction(_: { ok?: boolean; message?: string; error?: string } | undefined, fd: FormData) {
  const s = await auth.requireEditor();
  const ids = bulkIds(fd.getAll("ids"));
  const op = String(fd.get("op"));
  if (!["assign_me", "high", "low"].includes(op)) return { error: "Unknown action." };
  if (!ids.length) return { error: "Select at least one bug." };
  let done = 0;
  for (const id of ids) {
    const [b] = await sql()`select assignee_id, priority from bb_bugs where id = ${id} and workspace_id = ${s.workspaceId}`;
    if (!b) continue;
    const r = await updateBugMeta(s.workspaceId, s.name, {
      bugId: id, assigneeId: op === "assign_me" ? s.userId : ((b.assignee_id as string | null) ?? ""), priority: op === "assign_me" ? (b.priority as string) : op,
    });
    if (!("error" in r)) done++;
  }
  revalidatePath("/app", "layout");
  return { ok: true, message: bulkMessage(done, ids.length, ["bug", "bugs"], op === "assign_me" ? "assigned to you" : `set to ${op} priority`) };
}

// ---------- G13: reproduction templates, suggested severity/labels ----------
export async function saveTemplateAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = Object.fromEntries(["projectId", "templateName", "steps", "expected", "actual", "environment"].map((k) => [k, str(fd, k)]));
  const r = await saveTemplate(s.workspaceId, { projectId: values.projectId!, name: values.templateName!, steps: values.steps!, expected: values.expected!, actual: values.actual!, environment: values.environment! });
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true, message: "Template saved" };
}

export async function deleteTemplateAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteTemplate(s.workspaceId, str(fd, "template"));
  refresh();
}

/** Applies the suggested severity and adds the suggested labels; everything else on the bug stays as it is. */
export async function applySuggestionAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const found = await getBug(s.workspaceId, str(fd, "ref"));
  if (!found) return { error: "Bug not found." };
  const b = found.bug;
  const labels = [...new Set([...(b.labels ?? []), ...str(fd, "labels").split(",").map((l) => l.trim()).filter(Boolean)])].join(", ");
  const r = await updateBugMeta(s.workspaceId, s.name, {
    bugId: b.id, assigneeId: b.assignee_id ?? "", priority: b.priority, severity: str(fd, "severity") || b.severity, labels,
    foundIn: b.found_in ?? "", fixedIn: b.fixed_in ?? "", regression: b.regression,
  });
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true, message: r.changed ? "Applied" : "Already set" };
}
