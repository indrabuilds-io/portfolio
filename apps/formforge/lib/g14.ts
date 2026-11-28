import "server-only";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { sql } from "@p10/core/db.ts";
import { allow, clientIp } from "@p10/core/limit.ts";
import { auth } from "./auth.ts";
import { checkDesign, type Field } from "./fields.ts";
import { isAccess, type Access } from "./g14-rules.ts";

/**
 * G14a server side: private forms and reusable groups of questions.
 * A password is stored only as a salted scrypt hash. Opening a form with it sets a cookie that only works for that
 * form and stops working when the password changes.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${scryptSync(pw, salt, 32).toString("base64url")}`;
}
function checkPassword(pw: string, stored: string) {
  const [, salt, hash] = stored.split("$");
  if (!salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = scryptSync(pw, Buffer.from(salt, "base64url"), want.length);
  return timingSafeEqual(want, got);
}
const cookieName = (formId: string) => `ff_open_${formId.replace(/-/g, "").slice(0, 16)}`;
const cookieValue = (formId: string, hash: string) => createHash("sha256").update(`${formId}:${hash}`).digest("base64url");

export async function setAccess(ws: string, formId: string, input: { access: string; password: string }) {
  if (!UUID.test(formId)) return { error: "Form not found." };
  if (!isAccess(input.access)) return { error: "Choose who can answer." };
  const [f] = await sql()`select password_hash from ff_forms where id = ${formId} and workspace_id = ${ws}`;
  if (!f) return { error: "Form not found." };
  let hash = f.password_hash as string;
  if (input.access === "password") {
    const pw = input.password;
    if (pw) {
      if (pw.length < 6 || pw.length > 100) return { error: "Use a password of 6 to 100 characters." };
      hash = hashPassword(pw);
    } else if (!hash) return { error: "Set a password for this form." };
  }
  await sql()`update ff_forms set access = ${input.access}, password_hash = ${input.access === "password" ? hash : ""}, updated_at = now()
    where id = ${formId} and workspace_id = ${ws}`;
  return { ok: true as const };
}

export type Gate = { ok: true } | { ok: false; need: "password" | "signin" };

/** May this visitor see and answer the form? Used by the public page AND again when answers are sent. */
export async function canAnswer(f: { id: string; workspace_id: string; access?: string; password_hash?: string }): Promise<Gate> {
  const access = (f.access ?? "public") as Access;
  if (access === "public") return { ok: true };
  if (access === "members") {
    const s = await auth.getSession();
    return s && s.workspaceId === f.workspace_id ? { ok: true } : { ok: false, need: "signin" };
  }
  const c = (await cookies()).get(cookieName(f.id))?.value;
  return c && f.password_hash && c === cookieValue(f.id, f.password_hash) ? { ok: true } : { ok: false, need: "password" };
}

/** Checks the password for a form link (5 tries per 10 minutes per network and form), then remembers it for 12 hours. */
export async function unlock(f: { id: string; token: string; access: string; password_hash: string }, password: string) {
  if (f.access !== "password" || !f.password_hash) return { error: "This form does not need a password." };
  if (!allow(`ff-pw:${f.id}:${await clientIp()}`, 5, 10 * 60_000)) return { error: "Too many tries. Please wait a few minutes." };
  if (!password || !checkPassword(password.slice(0, 100), f.password_hash)) return { error: "That password is not right." };
  (await cookies()).set(cookieName(f.id), cookieValue(f.id, f.password_hash), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: `/f/${f.token}`, maxAge: 12 * 3600,
  });
  return { ok: true as const };
}

// ---------- Reusable groups ----------

export type Group = { id: string; name: string; fields: Field[] };

export async function listGroups(ws: string) {
  return (await sql()`select id, name, fields from ff_groups where workspace_id = ${ws} order by name`) as unknown as Group[];
}

/** Saves some questions as a named group. Page breaks are left out; rules may point only inside the group. */
export async function saveGroup(ws: string, name: string, raw: unknown) {
  const n = name.trim().slice(0, 60);
  if (!n) return { error: "Give the group a name." };
  const list = Array.isArray(raw) ? raw.filter((f) => (f as { type?: string })?.type !== "page") : [];
  if (!list.length) return { error: "Choose at least one question for the group." };
  const ids = new Set(list.map((f) => (f as { id?: string }).id));
  // A rule that points outside the group is removed (it could not work in another form).
  const inside = list.map((f) => {
    const r = f as Field;
    return r.showIf && !ids.has(r.showIf.field) ? { ...r, showIf: null } : r;
  });
  const checked = checkDesign(inside);
  if ("error" in checked) return { error: checked.error };
  const [{ c }] = await sql()`select count(*)::int as c from ff_groups where workspace_id = ${ws}`;
  if (c >= 30) return { error: "You can keep up to 30 groups. Delete one first." };
  const [dup] = await sql()`select 1 from ff_groups where workspace_id = ${ws} and lower(name) = lower(${n})`;
  if (dup) return { error: `A group called “${n}” already exists.` };
  await sql()`insert into ff_groups (workspace_id, name, fields) values (${ws}, ${n}, ${sql().json(checked.fields as never)})`;
  return { ok: true as const, count: checked.fields.length };
}

export async function deleteGroup(ws: string, id: string) {
  if (!UUID.test(id)) return;
  await sql()`delete from ff_groups where id = ${id} and workspace_id = ${ws}`;
}
