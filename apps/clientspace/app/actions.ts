"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { allow, clientIp } from "@p10/core/limit.ts";
import { auth } from "@/lib/auth.ts";
import {
  addMilestone, addRequest, addTask, deleteMilestone, deleteRequest, deleteTask, fulfilRequest, markReminded, setExpiry,
  summaryWithClaude, toggleClientTask, toggleMilestone,
} from "@/lib/hub-data.ts";
import {
  agencyComment,
  createApproval,
  createClient,
  decide,
  deleteFile,
  getClient,
  newVersion,
  portalByToken,
  regenerateLink,
  saveFile,
} from "@/lib/portal.ts";
import { createProject, markShared, markWelcomed, projectIn, saveAccess, saveBrand, setProjectStatus } from "@/lib/g8.ts";

type FormState = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
const refresh = () => revalidatePath("/", "layout");
const filesOf = (fd: FormData) => fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 10);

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

// ---------- Agency ----------
export async function createClientAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = { company: str(fd, "company"), contact: str(fd, "contact"), email: str(fd, "email") };
  const r = await createClient(s.workspaceId, s.name, { name: values.company, contact: values.contact, email: values.email, color: str(fd, "color") });
  if ("error" in r) return { error: r.error, values };
  refresh();
  redirect(`/app/c/${r.id}/setup`); // G8: client onboarding checklist
}

export async function regenerateLinkAction(fd: FormData) {
  const s = await auth.requireEditor();
  await regenerateLink(s.workspaceId, s.name, str(fd, "clientId"));
  refresh();
}

export type UploadResult = { ok: number; errors: string[]; lastId?: string };

export async function agencyUploadAction(fd: FormData): Promise<UploadResult> {
  const s = await auth.requireEditor();
  const client = await getClient(s.workspaceId, str(fd, "clientId"));
  if (!client) return { ok: 0, errors: ["Client not found."] };
  const out: UploadResult = { ok: 0, errors: [] };
  for (const f of filesOf(fd)) {
    const r = await saveFile(s.workspaceId, client.id, { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }, { name: s.name, fromClient: false }, await projectIn(client.id, str(fd, "projectId")));
    if ("error" in r) out.errors.push(`${f.name}: ${r.error}`);
    else {
      out.ok++;
      out.lastId = r.id;
    }
  }
  refresh();
  return out;
}

export async function deleteFileAction(fd: FormData) {
  const s = await auth.requireEditor();
  await deleteFile(s.workspaceId, s.name, str(fd, "fileId"));
  refresh();
}

export async function createApprovalAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const client = await getClient(s.workspaceId, str(fd, "clientId"));
  const values = { title: str(fd, "title"), description: str(fd, "description"), due: str(fd, "due") };
  if (!client) return { error: "Client not found.", values };
  let fileId: string | null = str(fd, "fileId") || null;
  const upload = filesOf(fd)[0];
  const projectId = await projectIn(client.id, str(fd, "projectId"));
  if (upload) {
    const r = await saveFile(s.workspaceId, client.id, { name: upload.name, bytes: new Uint8Array(await upload.arrayBuffer()) }, { name: s.name, fromClient: false }, projectId);
    if ("error" in r) return { error: r.error, values };
    fileId = r.id;
  }
  const r = await createApproval(s.workspaceId, s.name, client.id, { ...values, fileId }, projectId);
  if ("error" in r) return { error: r.error, values };
  refresh();
  redirect(`/app/c/${client.id}/a/${r.id}`);
}

export async function newVersionAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const client = await getClient(s.workspaceId, str(fd, "clientId"));
  if (!client) return { error: "Client not found." };
  let fileId: string | null = null;
  const upload = filesOf(fd)[0];
  if (upload) {
    const r = await saveFile(s.workspaceId, client.id, { name: upload.name, bytes: new Uint8Array(await upload.arrayBuffer()) }, { name: s.name, fromClient: false });
    if ("error" in r) return { error: r.error, values: { note: str(fd, "note") } };
    fileId = r.id;
  }
  const r = await newVersion(s.workspaceId, s.name, str(fd, "approvalId"), fileId, str(fd, "note"));
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

export async function agencyCommentAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await agencyComment(s.workspaceId, s.name, str(fd, "approvalId"), str(fd, "body"));
  if ("error" in r) return { error: r.error, values: { body: str(fd, "body") } };
  refresh();
  return { ok: true };
}

// ---------- Client portal (no account; secret link) ----------
export async function decideAction(_: FormState, fd: FormData): Promise<FormState> {
  const values = { name: str(fd, "person"), comment: str(fd, "comment") };
  if (!allow(`decide:${await clientIp()}`, 30, 10 * 60_000)) return { error: "Too many requests. Please wait a few minutes.", values };
  const r = await decide(str(fd, "token"), {
    approvalId: str(fd, "approvalId"),
    decision: str(fd, "decision"),
    name: values.name,
    comment: values.comment,
  });
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

export async function portalUploadAction(fd: FormData): Promise<UploadResult> {
  if (!allow(`pupload:${await clientIp()}`, 20, 10 * 60_000)) return { ok: 0, errors: ["Too many uploads. Please wait a few minutes."] };
  const c = await portalByToken(str(fd, "token"));
  if (!c) return { ok: 0, errors: ["This link is no longer valid."] };
  const name = str(fd, "person").trim().slice(0, 80) || c.contact_name;
  const out: UploadResult = { ok: 0, errors: [] };
  for (const f of filesOf(fd).slice(0, 5)) {
    const r = await saveFile(c.workspace_id, c.id, { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }, { name, fromClient: true });
    if ("error" in r) out.errors.push(`${f.name}: ${r.error}`);
    else out.ok++;
  }
  refresh();
  return out;
}

// ---------- Progress hub (agency) ----------
const me = async () => { const s = await auth.requireEditor(); return { ws: s.workspaceId, actor: s.name }; };

export async function addMilestoneAction(_: FormState, fd: FormData): Promise<FormState> {
  const { ws, actor } = await me();
  const r = await addMilestone(ws, actor, str(fd, "clientId"), str(fd, "title"), str(fd, "due"), await projectIn(str(fd, "clientId"), str(fd, "projectId")));
  if ("error" in r) return { error: r.error, values: { title: str(fd, "title"), due: str(fd, "due") } };
  refresh();
  return { ok: true };
}
export async function toggleMilestoneAction(fd: FormData) { const { ws, actor } = await me(); await toggleMilestone(ws, actor, str(fd, "id")); refresh(); }
export async function deleteMilestoneAction(fd: FormData) { const { ws } = await me(); await deleteMilestone(ws, str(fd, "id")); refresh(); }

export async function addRequestAction(_: FormState, fd: FormData): Promise<FormState> {
  const { ws, actor } = await me();
  const values = { title: str(fd, "title"), note: str(fd, "note"), due: str(fd, "due"), template: str(fd, "template") };
  const r = await addRequest(ws, actor, str(fd, "clientId"), values, await projectIn(str(fd, "clientId"), str(fd, "projectId")));
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}
export async function deleteRequestAction(fd: FormData) { const { ws } = await me(); await deleteRequest(ws, str(fd, "id")); refresh(); }

export async function addTaskAction(_: FormState, fd: FormData): Promise<FormState> {
  const { ws, actor } = await me();
  const r = await addTask(ws, actor, str(fd, "clientId"), str(fd, "title"), str(fd, "due"), await projectIn(str(fd, "clientId"), str(fd, "projectId")));
  if ("error" in r) return { error: r.error, values: { title: str(fd, "title"), due: str(fd, "due") } };
  refresh();
  return { ok: true };
}
export async function deleteTaskAction(fd: FormData) { const { ws } = await me(); await deleteTask(ws, str(fd, "id")); refresh(); }

export async function setExpiryAction(fd: FormData) { const { ws, actor } = await me(); await setExpiry(ws, actor, str(fd, "clientId"), str(fd, "expiry")); refresh(); }

export async function markRemindedAction(fd: FormData) {
  const { ws, actor } = await me();
  await markReminded(ws, actor, str(fd, "clientId"), fd.getAll("approvalId").map(String));
  refresh();
}

export async function summaryWithClaudeAction(clientId: string) {
  const { ws } = await me();
  return summaryWithClaude(ws, String(clientId));
}

// ---------- Progress hub (client portal) ----------
export async function fulfilRequestAction(_: FormState, fd: FormData): Promise<FormState> {
  if (!allow(`pupload:${await clientIp()}`, 20, 10 * 60_000)) return { error: "Too many uploads. Please wait a few minutes." };
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) return { error: "Choose a file first." };
  if (f.size > 4 * 1024 * 1024) return { error: "Files can be up to 4 MB." };
  const r = await fulfilRequest(str(fd, "token"), str(fd, "requestId"), str(fd, "person"), { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

export async function toggleClientTaskAction(fd: FormData) {
  if (!allow(`ptask:${await clientIp()}`, 60, 10 * 60_000)) return;
  await toggleClientTask(str(fd, "token"), str(fd, "taskId"), str(fd, "person"));
  refresh();
}

// ---------- G8: projects, access, brand, onboarding ----------
export async function createProjectAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const client = await getClient(s.workspaceId, str(fd, "clientId"));
  if (!client) return { error: "Client not found." };
  const r = await createProject(s.workspaceId, s.name, client.id, str(fd, "name"), str(fd, "kit"));
  if ("error" in r) return { error: r.error, values: { name: str(fd, "name"), kit: str(fd, "kit") } };
  refresh();
  const back = str(fd, "back");
  redirect(back === "setup" ? `/app/c/${client.id}/setup` : `/app/c/${client.id}?p=${r.id}`);
}
export async function projectStatusAction(fd: FormData) {
  const s = await auth.requireEditor();
  await setProjectStatus(s.workspaceId, s.name, str(fd, "id"), str(fd, "status"));
  refresh();
}
export async function saveAccessAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const client = await getClient(s.workspaceId, str(fd, "clientId"));
  if (!client) return { error: "Client not found." };
  const r = await saveAccess(s.workspaceId, s.name, client.id, {
    restricted: str(fd, "who") === "chosen", canApprove: str(fd, "portal") !== "view", members: fd.getAll("member").map(String),
  });
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}
export async function saveBrandAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const logo = fd.get("logo");
  const file = logo instanceof File && logo.size > 0 ? { name: logo.name, bytes: new Uint8Array(await logo.arrayBuffer()) } : null;
  const r = await saveBrand(s.workspaceId, { name: str(fd, "name"), accent: str(fd, "accent"), logo: file, removeLogo: str(fd, "removeLogo") === "1" });
  if ("error" in r) return { error: r.error, values: { name: str(fd, "name"), accent: str(fd, "accent") } };
  refresh();
  return { ok: true };
}
export async function markSharedAction(clientId: string) {
  const s = await auth.requireEditor();
  await markShared(s.workspaceId, s.name, String(clientId));
  refresh();
}
export async function welcomedAction(fd: FormData) {
  const c = await portalByToken(str(fd, "token"));
  if (!c) return;
  if (!(await allow(`welcome:${await clientIp()}`, 20, 60_000))) return;
  await markWelcomed(c.id, c.workspace_id, c.contact_name);
  refresh();
}
