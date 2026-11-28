"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth.ts";
import { applyCount, saveCounted, startCount } from "@/lib/counts.ts";
import { setLineBatch } from "@/lib/batches.ts";
import { addLocation, recordReturn, transfer } from "@/lib/locations.ts";
import { notifyIfLow } from "@/lib/alerts.ts";
import {
  adjustStock,
  advanceOrder,
  archiveProduct,
  createOrder,
  draftReorders,
  saveProduct,
  saveSupplier,
  setLine,
} from "@/lib/inventory.ts";
import { bulkIds, bulkMessage } from "@p10/core/views-rules.ts";
import { addVariants } from "@/lib/g10.ts";

type FormState = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
const all = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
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

// ---------- Products ----------
export async function saveProductAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = all(fd);
  const r = await saveProduct(s.workspaceId, s.name, values);
  if ("error" in r) return { error: r.error, values };
  refresh();
  if (!values.id) redirect(`/app/products/${r.id}`);
  return { ok: true };
}

export async function adjustAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = all(fd);
  const r = await adjustStock(s.workspaceId, s.name, str(fd, "productId"), { mode: str(fd, "mode"), qty: str(fd, "qty"), reason: str(fd, "reason"), location: str(fd, "location") });
  if (!("error" in r)) await notifyIfLow(s.workspaceId, str(fd, "productId"), s.userId);
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

export async function archiveAction(fd: FormData) {
  const s = await auth.requireEditor();
  await archiveProduct(s.workspaceId, str(fd, "id"));
  refresh();
  redirect("/app/products");
}

// ---------- Suppliers ----------
export async function supplierAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = all(fd);
  const r = await saveSupplier(s.workspaceId, { name: str(fd, "supplierName"), email: str(fd, "email"), lead: str(fd, "lead") });
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true };
}

// ---------- Orders ----------
export async function newOrderAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const kind = str(fd, "kind") === "sales" ? "sales" : "purchase";
  const r = await createOrder(s.workspaceId, kind, { supplier: str(fd, "supplier"), customer: str(fd, "customer"), location: str(fd, "location") });
  if ("error" in r) return { error: r.error, values: all(fd) };
  refresh();
  redirect(`/app/orders/${r.id}`);
}

export async function reorderAction() {
  const s = await auth.requireEditor();
  const ids = await draftReorders(s.workspaceId);
  refresh();
  redirect(ids.length === 1 ? `/app/orders/${ids[0]}` : "/app/orders?kind=purchase");
}

export async function lineAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await setLine(s.workspaceId, str(fd, "orderId"), { product: str(fd, "product"), qty: str(fd, "qty"), price: str(fd, "price") });
  if ("error" in r) return { error: r.error, values: all(fd) };
  refresh();
  return { ok: true };
}

export async function advanceAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const to = str(fd, "to");
  if (to !== "open" && to !== "done" && to !== "cancelled") return { error: "Unknown step." };
  const r = await advanceOrder(s.workspaceId, s.name, str(fd, "orderId"), to);
  if ("error" in r) return { error: r.error };
  refresh();
  return { ok: true };
}

// ---------- Locations, transfers, returns ----------
export async function addLocationAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await addLocation(s.workspaceId, str(fd, "locationName"));
  if ("error" in r) return { error: r.error, values: all(fd) };
  refresh();
  return { ok: true };
}

export async function transferAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await transfer(s.workspaceId, s.name, { product: str(fd, "product"), from: str(fd, "from"), to: str(fd, "to"), qty: str(fd, "qty"), note: str(fd, "note") });
  if ("error" in r) return { error: r.error, values: all(fd) };
  refresh();
  return { ok: true, values: { number: String(r.number) } };
}

export async function returnAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await recordReturn(s.workspaceId, s.name, {
    product: str(fd, "productId"), location: str(fd, "location"), qty: str(fd, "qty"), condition: str(fd, "condition"), reason: str(fd, "reason"), customer: str(fd, "customer"),
  });
  if ("error" in r) return { error: r.error, values: all(fd) };
  refresh();
  return { ok: true, values: { restocked: r.restocked ? "1" : "" } };
}

// ---------- Stock counts and lots ----------
export async function startCountAction(fd: FormData) {
  const s = await auth.requireEditor();
  const r = await startCount(s.workspaceId, s.name, str(fd, "location"));
  if ("error" in r) redirect("/app/counts");
  redirect(`/app/counts/${r.id}`);
}

export async function saveCountAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const id = str(fd, "countId");
  const r = await saveCounted(s.workspaceId, id, all(fd));
  if ("error" in r) return { error: r.error };
  if (str(fd, "apply") === "1") {
    const a = await applyCount(s.workspaceId, s.name, id);
    if ("error" in a) return { error: a.error };
    refresh();
    return { ok: true, values: { applied: String(a.changed) } };
  }
  refresh();
  return { ok: true };
}

export async function lineBatchAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const r = await setLineBatch(s.workspaceId, str(fd, "orderId"), str(fd, "product"), str(fd, "code"), str(fd, "expires"));
  if ("error" in r) return { error: r.error, values: all(fd) };
  refresh();
  return { ok: true };
}

/** Bulk archive on the product list (the same function as the product page's Archive button). */
export async function bulkProductsAction(_: { ok?: boolean; message?: string; error?: string } | undefined, fd: FormData) {
  const s = await auth.requireEditor();
  const ids = bulkIds(fd.getAll("ids"));
  if (String(fd.get("op")) !== "archive") return { error: "Unknown action." };
  if (!ids.length) return { error: "Select at least one product." };
  for (const id of ids) await archiveProduct(s.workspaceId, id);
  refresh();
  return { ok: true, message: bulkMessage(ids.length, ids.length, ["product", "products"], "archived") };
}

// ---------- G10: variants ----------
export async function addVariantsAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await auth.requireEditor();
  const values = all(fd);
  const r = await addVariants(s.workspaceId, str(fd, "productId"), str(fd, "options"));
  if ("error" in r) return { error: r.error, values };
  refresh();
  return { ok: true, values: { added: String(r.added) } };
}
