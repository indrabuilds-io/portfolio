"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth.ts";
import { createDrafted, draftFromSentence, summaryWithClaude } from "@/lib/report.ts";
import type { Draft } from "@/lib/report-rules.ts";
import { addAttachments, deleteAttachment, markRead, saveAsTemplate, templateByKey } from "@/lib/collab.ts";
import { addDependency, createMilestone, deleteMilestone, removeDependency } from "@/lib/plan.ts";
import {
  addCheck,
  addColumn,
  addComment,
  createProject,
  createTask,
  deleteCheck,
  deleteTask,
  moveTask,
  renameColumn,
  toggleCheck,
  updateTask,
} from "@/lib/board.ts";
import { createCycle, createGoal, createRule, deleteCycle, deleteGoal, deleteRule } from "@/lib/g7.ts";

type FormState = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
const me = async () => {
  const s = await auth.requireEditor();
  return { s, user: { id: s.userId, name: s.name } };
};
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

// ---------- Projects and columns ----------
export async function createProjectAction(_: FormState, fd: FormData): Promise<FormState> {
  const { s, user } = await me();
  const r = await createProject(s.workspaceId, user, {
    name: str(fd, "projectName"),
    description: str(fd, "description"),
    color: str(fd, "color"),
    template: str(fd, "template") ? await templateByKey(s.workspaceId, str(fd, "template")) : null,
  });
  if ("error" in r) return { error: r.error, values: { projectName: str(fd, "projectName"), description: str(fd, "description"), template: str(fd, "template") } };
  refresh();
  redirect(`/app/p/${r.id}`);
}

export async function addColumnAction(fd: FormData) {
  const { s } = await me();
  await addColumn(s.workspaceId, str(fd, "projectId"), str(fd, "columnName"));
  refresh();
}

export async function renameColumnAction(columnId: string, name: string) {
  const { s } = await me();
  await renameColumn(s.workspaceId, columnId, name);
  refresh();
}

// ---------- Tasks ----------
export async function createTaskAction(columnId: string, title: string) {
  const { s, user } = await me();
  const r = await createTask(s.workspaceId, user, { columnId, title });
  refresh();
  return r;
}

export async function moveTaskAction(taskId: string, columnId: string, beforeId: string | null) {
  const { s, user } = await me();
  const r = await moveTask(s.workspaceId, user, { taskId, columnId, beforeId });
  refresh();
  return r;
}

export async function updateTaskAction(fd: FormData) {
  const { s, user } = await me();
  const patch: Record<string, string> = {};
  for (const k of ["title", "description", "assignee", "due", "priority", "labels", "milestone", "repeat", "goal", "cycle"]) if (fd.has(k)) patch[k] = str(fd, k);
  await updateTask(s.workspaceId, user, str(fd, "taskId"), patch);
  refresh();
}

export async function deleteTaskAction(fd: FormData) {
  const { s, user } = await me();
  const r = await deleteTask(s.workspaceId, user, str(fd, "taskId"));
  refresh();
  if ("projectId" in r) redirect(`/app/p/${r.projectId}`);
}

export async function addCheckAction(fd: FormData) {
  const { s } = await me();
  await addCheck(s.workspaceId, str(fd, "taskId"), str(fd, "text"));
  refresh();
}

export async function toggleCheckAction(fd: FormData) {
  const { s } = await me();
  await toggleCheck(s.workspaceId, str(fd, "checkId"));
  refresh();
}

export async function deleteCheckAction(fd: FormData) {
  const { s } = await me();
  await deleteCheck(s.workspaceId, str(fd, "checkId"));
  refresh();
}

export async function commentAction(_: FormState, fd: FormData): Promise<FormState> {
  const { s, user } = await me();
  const r = await addComment(s.workspaceId, user, str(fd, "taskId"), str(fd, "body"));
  if ("error" in r) return { error: r.error, values: { body: str(fd, "body") } };
  refresh();
  return { ok: true, values: { mentioned: String(r.mentioned) } };
}

// ---------- Dependencies and milestones ----------
export async function addDependencyAction(_: FormState, fd: FormData): Promise<FormState> {
  const { s, user } = await me();
  const r = await addDependency(s.workspaceId, user, str(fd, "taskId"), str(fd, "blockedBy"));
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

export async function removeDependencyAction(fd: FormData) {
  const { s } = await me();
  await removeDependency(s.workspaceId, str(fd, "taskId"), str(fd, "blockedBy"));
  refresh();
}

export async function createMilestoneAction(_: FormState, fd: FormData): Promise<FormState> {
  const { s, user } = await me();
  const values = { name: str(fd, "milestoneName"), due: str(fd, "due") };
  const r = await createMilestone(s.workspaceId, user, str(fd, "projectId"), values.name, values.due);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

export async function deleteMilestoneAction(fd: FormData) {
  const { s } = await me();
  await deleteMilestone(s.workspaceId, str(fd, "id"));
  refresh();
}

// ---------- Attachments, notifications, templates ----------
export async function addAttachmentsAction(_: FormState, fd: FormData): Promise<FormState> {
  const { s, user } = await me();
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const uploads = await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
  const r = await addAttachments(s.workspaceId, user, str(fd, "taskId"), uploads);
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

export async function deleteAttachmentAction(fd: FormData) {
  const { s } = await me();
  await deleteAttachment(s.workspaceId, str(fd, "id"));
  refresh();
}

export async function openNotificationAction(fd: FormData) {
  const { s } = await me();
  const to = await markRead(s.workspaceId, s.userId, Number(str(fd, "id")));
  refresh();
  redirect(to ?? "/app/notifications");
}

export async function markAllReadAction() {
  const { s } = await me();
  await markRead(s.workspaceId, s.userId);
  refresh();
}

export async function saveTemplateAction(_: FormState, fd: FormData): Promise<FormState> {
  const { s } = await me();
  const r = await saveAsTemplate(s.workspaceId, str(fd, "projectId"), str(fd, "templateName"));
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true, values: { name: r.name } };
}

// ---------- Report, AI summary, drafting ----------
export async function draftTasksAction(text: string) {
  const { s } = await me();
  return draftFromSentence(s.workspaceId, String(text ?? ""));
}

export async function addDraftsAction(projectId: string, drafts: Draft[]) {
  const { s, user } = await me();
  const r = await createDrafted(s.workspaceId, user, String(projectId), drafts);
  refresh();
  return r;
}

export async function summaryWithClaudeAction(projectId: string) {
  const { s } = await me();
  return summaryWithClaude(s.workspaceId, String(projectId));
}

// ---------- G7: goals, cycles, automation rules ----------
export async function createGoalAction(_: FormState, fd: FormData): Promise<FormState> {
  const { s, user } = await me();
  const values = { title: str(fd, "goalTitle"), target: str(fd, "target") };
  const r = await createGoal(s.workspaceId, user, str(fd, "projectId"), values.title, values.target);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}
export async function deleteGoalAction(fd: FormData) {
  const { s } = await me();
  await deleteGoal(s.workspaceId, str(fd, "id"));
  refresh();
}
export async function createCycleAction(_: FormState, fd: FormData): Promise<FormState> {
  const { s, user } = await me();
  const values = { name: str(fd, "cycleName"), starts: str(fd, "starts"), ends: str(fd, "ends") };
  const r = await createCycle(s.workspaceId, user, str(fd, "projectId"), values.name, values.starts, values.ends);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}
export async function deleteCycleAction(fd: FormData) {
  const { s } = await me();
  await deleteCycle(s.workspaceId, str(fd, "id"));
  refresh();
}
export async function createRuleAction(_: FormState, fd: FormData): Promise<FormState> {
  const { s, user } = await me();
  const values = { column: str(fd, "column"), action: str(fd, "action"), value: str(fd, "value") };
  const r = await createRule(s.workspaceId, user, str(fd, "projectId"), values);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}
export async function deleteRuleAction(fd: FormData) {
  const { s } = await me();
  await deleteRule(s.workspaceId, str(fd, "id"));
  refresh();
}

/** Dashboard rebalance suggestion: hand a task to someone else (same path as the task form, so it is logged and notified). */
export async function reassignAction(fd: FormData) {
  const { s, user } = await me();
  if (s.role !== "owner" && s.role !== "admin") return;
  await updateTask(s.workspaceId, user, str(fd, "taskId"), { assignee: str(fd, "to") });
  refresh();
}
