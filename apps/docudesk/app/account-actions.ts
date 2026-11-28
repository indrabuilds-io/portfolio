"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { rateAi } from "@p10/core/ai-feedback.ts";
import { sendFeedback } from "@p10/core/feedback.ts";
import { showOnboardingAgain, skipOnboarding } from "@p10/core/onboarding.ts";
import type { RateInput } from "@p10/core/ui/ai-rating.tsx";
import { readNotification, savePrefs } from "@p10/core/notify.ts";
import { nav, notificationKinds } from "@/lib/brand.ts";
import { deleteView, saveView } from "@p10/core/views.ts";
import { auth } from "@/lib/auth.ts";

// Shared account, team and sign-in security actions (same file in every app; logic in packages/core/src/auth.ts).
type Res = { error?: string; ok?: boolean; link?: string; secret?: string; url?: string; devLink?: string; done?: boolean; now?: "on" | "off" } | undefined;
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
const done = () => revalidatePath("/app/account");

/** Deletes the signed-in account (the server checks the session and the typed confirmation again). */
export async function deleteAccountAction(_: { error?: string } | undefined, fd: FormData) {
  const r = await auth.deleteAccount(str(fd, "confirm"));
  if ("error" in r) return { error: r.error };
  redirect("/?deleted=1");
}

export async function inviteAction(_: Res, fd: FormData): Promise<Res> {
  const r = await auth.invite(str(fd, "email"), str(fd, "role"));
  if ("error" in r) return { error: r.error };
  done();
  return { ok: true, link: r.link };
}

export async function revokeInviteAction(_: Res, fd: FormData): Promise<Res> {
  const r = await auth.revokeInvite(str(fd, "id"));
  if ("error" in r) return { error: r.error };
  done();
  return { ok: true };
}

export async function setRoleAction(_: Res, fd: FormData): Promise<Res> {
  const r = await auth.setRole(str(fd, "user"), str(fd, "role"));
  if ("error" in r) return { error: r.error };
  done();
  return { ok: true };
}

export async function switchWorkspaceAction(fd: FormData) {
  await auth.switchWorkspace(str(fd, "workspace"));
  revalidatePath("/app", "layout");
  redirect("/app");
}

export async function twoStepStartAction(): Promise<Res> {
  const r = await auth.twoStepStart();
  if ("error" in r) return { error: r.error };
  return { ok: true, secret: r.secret, url: r.url };
}

export async function twoStepConfirmAction(_: Res, fd: FormData): Promise<Res> {
  const on = str(fd, "mode") === "on";
  const r = await auth.twoStepConfirm(str(fd, "otp"), on);
  if ("error" in r) return { error: r.error };
  done();
  return { ok: true, done: true, now: on ? "on" : "off" };
}

export async function forgotAction(_: Res, fd: FormData): Promise<Res> {
  const r = await auth.requestReset(str(fd, "email"));
  if ("error" in r) return { error: r.error };
  return { ok: true, done: true, devLink: r.devLink };
}

export async function resetAction(_: Res, fd: FormData): Promise<Res> {
  const r = await auth.resetPassword(str(fd, "token"), str(fd, "password"));
  if ("error" in r) return { error: r.error };
  redirect("/login?reset=1");
}

export async function acceptInviteAction(_: Res, fd: FormData): Promise<Res> {
  const r = await auth.acceptInvite(str(fd, "token"), { name: str(fd, "fullname"), password: str(fd, "password") });
  if ("error" in r) return { error: r.error };
  redirect(r.signIn ? "/login" : "/app");
}

/** Feedback to the developer from the Help page (logic in packages/core/src/feedback.ts). */
export async function feedbackAction(_: { error?: string; ok?: boolean } | undefined, fd: FormData) {
  const s = await auth.requireSession();
  const r = await sendFeedback(auth.app, s, { kind: fd.get("kind"), message: fd.get("message"), page: fd.get("page") });
  if ("error" in r) return { error: r.error };
  revalidatePath("/app/help");
  return { ok: true };
}

/** Thumbs up/down on an AI output (logic in packages/core/src/ai-feedback.ts). Any signed-in member may rate. */
export async function rateAiAction(input: RateInput) {
  const s = await auth.requireSession();
  return rateAi(auth.app, s, input);
}

/** Getting-started checklist: hide it, or bring it back from Help. */
export async function skipOnboardingAction() {
  const s = await auth.requireSession();
  await skipOnboarding(auth.app, s);
  revalidatePath("/app");
}

export async function showOnboardingAction() {
  const s = await auth.requireSession();
  await showOnboardingAgain(auth.app, s);
  redirect("/app");
}

/** Account page → Preferences: time zone, notifications, start page (logic in packages/core/src/notify.ts). */
export async function savePrefsAction(_: { ok?: boolean; error?: string } | undefined, fd: FormData) {
  const s = await auth.requireSession();
  await savePrefs(auth.app, s, { timeZone: fd.get("timeZone"), muted: fd.getAll("muted"), startPage: fd.get("startPage") }, notificationKinds, nav.map((n) => n.href));
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Shared notifications (G2e): open one (marks it read) or mark all as read. */
export async function openNotificationAction(fd: FormData) {
  const s = await auth.requireSession();
  const href = await readNotification(s, Number(fd.get("id")));
  revalidatePath("/app", "layout");
  redirect(href ?? "/app/notifications");
}

export async function markAllNotificationsAction() {
  const s = await auth.requireSession();
  await readNotification(s);
  revalidatePath("/app", "layout");
}

/** Saved filters on a list (logic in packages/core/src/views.ts). */
export async function saveViewAction(_: { ok?: boolean; error?: string; name?: string } | undefined, fd: FormData) {
  const s = await auth.requireSession();
  const r = await saveView(auth.app, s, { path: fd.get("path"), name: fd.get("name"), query: fd.get("query") });
  if ("error" in r) return { error: r.error };
  revalidatePath("/app", "layout");
  return { ok: true, name: r.name };
}

export async function removeViewAction(fd: FormData) {
  const s = await auth.requireSession();
  await deleteView(s, Number(fd.get("id")));
  revalidatePath("/app", "layout");
}
