"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { allow, clientIp } from "@p10/core/limit.ts";
import { auth } from "@/lib/auth.ts";
import { joinWaitlist } from "@/lib/outbox.ts";
import { summaryWithClaude } from "@/lib/insights-data.ts";
import { notify } from "@p10/core/notify.ts";
import {
  addDayOff,
  addStaff,
  book,
  moveByOwner,
  rescheduleByToken,
  saveCustomerNotes,
  setNoShow,
  toggleStaff,
  bookingByToken,
  cancelByOwner,
  cancelByToken,
  publicDays,
  publicSlots,
  removeDayOff,
  saveHours,
  saveService,
  toggleService,
  updateSettings,
} from "@/lib/booking.ts";
import { addQuestion, deleteQuestion, moveQuestion, saveResource, setServiceNeeds, toggleResource } from "@/lib/g9.ts";
import { publicSuggest, rescheduleSuggest } from "@/lib/booking.ts";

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

// ---------- Owner ----------
export async function saveServiceAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = Object.fromEntries(["id", "svcName", "description", "duration", "price", "color", "capacity"].map((k) => [k, str(fd, k)]));
  const r = await saveService(s.workspaceId, { id: values.id, name: values.svcName!, description: values.description!, duration: values.duration!, price: values.price!, color: values.color!, capacity: values.capacity });
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

export async function toggleServiceAction(fd: FormData) {
  const s = await auth.requireEditor();
  await toggleService(s.workspaceId, str(fd, "id"));
  refresh();
}

export async function saveHoursAction(staffId: string, ranges: { weekday: number; start: number; end: number }[]) {
  const s = await auth.requireEditor();
  const r = await saveHours(s.workspaceId, String(staffId), ranges);
  refresh();
  return r;
}

export async function saveSettingsAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = Object.fromEntries(["business_name", "timezone", "buffer_min", "notice_hours", "horizon_days", "step_min", "cancel_hours"].map((k) => [k, str(fd, k)]));
  const r = await updateSettings(s.workspaceId, values);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

export async function addDayOffAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await addDayOff(s.workspaceId, str(fd, "day"), str(fd, "note"));
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

export async function removeDayOffAction(fd: FormData) {
  const s = await auth.requireEditor();
  await removeDayOff(s.workspaceId, str(fd, "day"));
  refresh();
}

export async function cancelBookingAction(fd: FormData) {
  const s = await auth.requireEditor();
  await cancelByOwner(s.workspaceId, str(fd, "id"));
  refresh();
}

export async function manualBookingAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = Object.fromEntries(["serviceId", "start", "person", "email", "notes", "staffId"].map((k) => [k, str(fd, k)]));
  const r = await book(s.workspaceId, { serviceId: values.serviceId!, start: values.start!, name: values.person!, email: values.email!, notes: values.notes!, staffId: values.staffId }, { manual: true });
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

// ---------- Public booking (no account) ----------
async function publicLimit(key: string, max: number) {
  return allow(`${key}:${await clientIp()}`, max, 10 * 60_000);
}

export async function daysAction(wsId: string, serviceId: string, staffId?: string) {
  if (!(await publicLimit("days", 300))) return null;
  return publicDays(wsId, serviceId, staffId || undefined);
}

export async function slotsAction(wsId: string, serviceId: string, date: string, staffId?: string) {
  if (!(await publicLimit("slots", 300))) return [];
  return publicSlots(wsId, serviceId, date, staffId || undefined);
}

export async function bookAction(wsId: string, input: { serviceId: string; start: string; name: string; email: string; notes: string; staffId?: string; website?: string; answers?: Record<string, string> }) {
  if (input.website) return { error: "Please try again." }; // honeypot
  if (!(await publicLimit("book", 10))) return { error: "Too many bookings from here. Please wait a few minutes." };
  const r = await book(wsId, input);
  if ("ok" in r) {
    await notify(auth.app, wsId, { to: "all", kind: "booking", href: "/app", body: `${input.name.trim().slice(0, 80)} booked online for ${new Date(input.start).toISOString().slice(0, 10)}.` });
    redirect(`/booking/${r.token}?new=1`);
  }
  return r;
}

export async function cancelOwnBookingAction(_: FormState, fd: FormData): Promise<FormState> {
  if (!(await publicLimit("cancel", 20))) return { error: "Too many tries. Please wait a few minutes." };
  const token = str(fd, "token");
  const before = await bookingByToken(token);
  const r = await cancelByToken(token);
  if ("error" in r) return { error: r.error };
  if (before && before.status === "confirmed") await notify(auth.app, before.workspace_id, { to: "all", kind: "booking_change", href: "/app",
    body: `${before.customer_name} cancelled their ${before.service_name} booking.` });
  revalidatePath(`/booking/${token}`);
  return { ok: true };
}

// ---------- Rescheduling (customer link) ----------
export async function rescheduleDaysAction(token: string) {
  if (!(await publicLimit("days", 300))) return null;
  const b = await bookingByToken(String(token));
  if (!b || !b.service_id || b.status !== "confirmed") return null;
  return publicDays(b.workspace_id, b.service_id, undefined, b.id);
}

export async function rescheduleSlotsAction(token: string, date: string) {
  if (!(await publicLimit("slots", 300))) return [];
  const b = await bookingByToken(String(token));
  if (!b || !b.service_id || b.status !== "confirmed") return [];
  return publicSlots(b.workspace_id, b.service_id, String(date), undefined, b.id);
}

export async function rescheduleAction(token: string, start: string) {
  if (!(await publicLimit("move", 20))) return { error: "Too many tries. Please wait a few minutes." };
  const r = await rescheduleByToken(String(token), String(start));
  if ("ok" in r) redirect(`/booking/${token}?moved=1`);
  return r;
}

// ---------- Staff, no-shows, moving, customers (owner) ----------
export async function addStaffAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await addStaff(s.workspaceId, str(fd, "staffName"), str(fd, "color"));
  if ("error" in r) return { error: r.error, values: { staffName: str(fd, "staffName") } };
  refresh();
  redirect(`/app/hours?staff=${r.id}`);
}

export async function toggleStaffAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await toggleStaff(s.workspaceId, str(fd, "id"));
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

export async function moveBookingAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await moveByOwner(s.workspaceId, str(fd, "id"), str(fd, "when"), str(fd, "staffId"));
  if ("error" in r) return { error: r.error, values: { when: str(fd, "when") } };
  refresh();
  return { ok: true };
}

export async function noShowAction(fd: FormData) {
  const s = await auth.requireEditor();
  await setNoShow(s.workspaceId, str(fd, "id"), str(fd, "value") === "yes");
  refresh();
}

export async function customerNotesAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  await saveCustomerNotes(s.workspaceId, str(fd, "id"), str(fd, "notes"));
  refresh();
  return { ok: true };
}

// ---------- Waitlist (public) and day summary (owner) ----------
export async function joinWaitlistAction(wsId: string, input: { serviceId: string; day: string; name: string; email: string }) {
  if (!(await publicLimit("wait", 10))) return { error: "Too many tries. Please wait a few minutes." };
  // Only days that are really full can be waited for.
  const days = await publicDays(String(wsId), String(input.serviceId));
  const d = days?.find((x) => x.date === input.day);
  if (!d || d.closed || d.free > 0) return { error: "That day is not full. Please book a time instead." };
  return joinWaitlist(String(wsId), String(input.serviceId), d.date, String(input.name ?? ""), String(input.email ?? ""));
}

export async function daySummaryWithClaudeAction() {
  const s = await auth.requireEditor();
  return summaryWithClaude(s.workspaceId);
}

// ---------- G9: questions, resources, suggestions ----------
type G9State = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
export async function addQuestionAction(_: G9State, fd: FormData): Promise<G9State> {
  const s = await auth.requireEditor();
  const v = { label: str(fd, "label"), kind: str(fd, "kind"), options: str(fd, "options"), required: str(fd, "required") === "1", serviceId: str(fd, "serviceId") };
  const r = await addQuestion(s.workspaceId, v);
  if ("error" in r) return { error: r.error, values: { label: v.label, options: v.options } };
  refresh();
  return { ok: true };
}
export async function deleteQuestionAction(fd: FormData) { const s = await auth.requireEditor(); await deleteQuestion(s.workspaceId, str(fd, "id")); refresh(); }
export async function moveQuestionAction(fd: FormData) { const s = await auth.requireEditor(); await moveQuestion(s.workspaceId, str(fd, "id"), Number(str(fd, "dir"))); refresh(); }
export async function saveResourceAction(_: G9State, fd: FormData): Promise<G9State> {
  const s = await auth.requireEditor();
  const v = { id: str(fd, "id") || undefined, name: str(fd, "name"), kind: str(fd, "kind"), quantity: str(fd, "quantity") };
  const r = await saveResource(s.workspaceId, v);
  if ("error" in r) return { error: r.error, values: { name: v.name } };
  refresh();
  return { ok: true };
}
export async function toggleResourceAction(fd: FormData) { const s = await auth.requireEditor(); await toggleResource(s.workspaceId, str(fd, "id")); refresh(); }
export async function serviceNeedsAction(serviceId: string, ids: string[]) {
  const s = await auth.requireEditor();
  const r = await setServiceNeeds(s.workspaceId, String(serviceId), Array.isArray(ids) ? ids.map(String).slice(0, 50) : []);
  refresh();
  return r;
}
export async function suggestAction(wsId: string, serviceId: string, staffId?: string, target?: string) {
  if (!(await publicLimit("slots", 300))) return [];
  return publicSuggest(String(wsId), String(serviceId), staffId ? String(staffId) : undefined, target ? String(target) : undefined);
}
export async function rescheduleSuggestAction(token: string) {
  if (!(await publicLimit("slots", 300))) return [];
  return rescheduleSuggest(String(token));
}
