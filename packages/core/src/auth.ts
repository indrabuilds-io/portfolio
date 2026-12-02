import "server-only";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sql, type Sql } from "./db.ts";
import { audit, auditFor } from "./audit.ts";
import { ensureSchema, type Migration } from "./migrate.ts";
import { allow, clientIp } from "./limit.ts";
import { canEdit, canManage, INVITE_ROLES, isRole, teamChange, type Role } from "./roles.ts";
import { newSecret, otpauthUrl, verifyCode } from "./totp.ts";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export type Session = {
  userId: string;
  name: string;
  email: string;
  isDemo: boolean;
  workspaceId: string;
  workspaceName: string;
  role: string;
};

export type AppConfig = {
  app: string;
  migrations: Migration[];
  /** Fills a fresh demo workspace with sample data. */
  seedDemo: (tx: Sql, ws: { workspaceId: string; userId: string }) => Promise<void>;
  /** Optional: delete stored files of demo workspaces before they are removed. */
  cleanupDemo?: (workspaceIds: string[]) => Promise<void>;
};

const SESSION_DAYS = 14;
const INVITE_DAYS = 7;
const RESET_MINUTES = 60;
const MFA_MINUTES = 5;
/** Sign-in attempts allowed per email + network, and per network, in 15 minutes. */
export const SIGN_IN_LIMIT = { perEmail: 8, perIp: 40, windowMs: 15 * 60_000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEMO_HOURS = 24;
/** Ready-made demo workspaces kept waiting, and how long one stays fresh enough to hand out. */
const DEMO_POOL = 2;
const DEMO_POOL_FRESH_MIN = 90;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 32);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(pw: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [kind, s, k] = stored.split("$");
  if (kind !== "scrypt" || !s || !k) return false;
  const want = Buffer.from(k, "base64");
  const got = await scrypt(pw, Buffer.from(s, "base64"), want.length);
  return timingSafeEqual(want, got);
}

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export function validateSignup(input: { name: string; email: string; password: string }) {
  const name = input.name.trim().slice(0, 80);
  const email = input.email.trim().toLowerCase();
  if (!name) return { error: "Please enter your name." } as const;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Please enter a valid email." } as const;
  if (input.password.length < 8) return { error: "Password needs at least 8 characters." } as const;
  return { name, email, password: input.password } as const;
}

/** Sign-in, sign-up, demo and session helpers for one app. */
export function createAuth(cfg: AppConfig) {
  const cookieName = `p10_${cfg.app}`;
  const ready = () => ensureSchema(cfg.app, cfg.migrations);

  async function startSession(userId: string, workspaceId: string, hours: number) {
    const token = randomBytes(32).toString("base64url");
    const expires = new Date(Date.now() + hours * 3600_000);
    await sql()`insert into core_sessions (token_hash, user_id, workspace_id, expires_at)
      values (${hashToken(token)}, ${userId}, ${workspaceId}, ${expires})`;
    (await cookies()).set(cookieName, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires,
    });
  }

  async function getSession(): Promise<Session | null> {
    const token = (await cookies()).get(cookieName)?.value;
    if (!token) return null;
    await ready();
    const rows = await sql()`
      select u.id as user_id, u.name, u.email, u.is_demo, w.id as workspace_id,
             w.name as workspace_name, m.role
      from core_sessions s
      join core_users u on u.id = s.user_id
      join core_workspaces w on w.id = s.workspace_id
      join core_members m on m.workspace_id = w.id and m.user_id = u.id
      where s.token_hash = ${hashToken(token)} and s.expires_at > now() and u.app = ${cfg.app}`;
    const r = rows[0];
    if (!r) return null;
    return {
      userId: r.user_id as string,
      name: r.name as string,
      email: r.email as string,
      isDemo: r.is_demo as boolean,
      workspaceId: r.workspace_id as string,
      workspaceName: r.workspace_name as string,
      role: r.role as string,
    };
  }

  async function requireSession(): Promise<Session> {
    const s = await getSession();
    if (!s) redirect("/login");
    return s;
  }

  /** For every action that changes data: viewers may look but not change. */
  async function requireEditor(): Promise<Session> {
    const s = await requireSession();
    if (!canEdit(s.role)) throw new Error("You have view-only access to this workspace. Ask an owner or admin for edit rights.");
    return s;
  }

  async function signUp(input: { name: string; email: string; password: string; workspace?: string }) {
    const v = validateSignup(input);
    if ("error" in v) return { error: v.error };
    if (!allow(`signup:${await clientIp()}`, 10, 3600_000)) return { error: "Too many new accounts from your network. Please try again in an hour." };
    await ready();
    const db = sql();
    const exists = await db`select 1 from core_users where app = ${cfg.app} and email = ${v.email}`;
    if (exists.length) return { error: "An account with this email already exists. Try signing in." };
    const hash = await hashPassword(v.password);
    const ids = await db.begin(async (tx) => {
      const [u] = await tx`insert into core_users (app, email, name, password_hash)
        values (${cfg.app}, ${v.email}, ${v.name}, ${hash}) returning id`;
      const wsName = (input.workspace?.trim() || `${v.name.split(" ")[0]}'s workspace`).slice(0, 80);
      const [w] = await tx`insert into core_workspaces (app, name)
        values (${cfg.app}, ${wsName}) returning id`;
      await tx`insert into core_members (workspace_id, user_id, role)
        values (${w.id}, ${u.id}, 'owner')`;
      return { userId: u.id as string, workspaceId: w.id as string };
    });
    await startSession(ids.userId, ids.workspaceId, SESSION_DAYS * 24);
    await audit(cfg.app, { action: "sign_up", userId: ids.userId, workspaceId: ids.workspaceId });
    return { ok: true as const };
  }

  /** Absolute links for invites and resets, from the request's own host. */
  async function origin() {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
    const local = host.startsWith("localhost") || host.startsWith("127.");
    return `${h.get("x-forwarded-proto") ?? (local ? "http" : "https")}://${host}`;
  }
  const mfaCookie = `${cookieName}_2step`;

  /** Most recently joined workspace (an accepted invite lands you there). */
  async function homeWorkspace(userId: string) {
    const [m] = await sql()`select workspace_id from core_members where user_id = ${userId} order by joined_at desc limit 1`;
    return (m?.workspace_id as string) ?? null;
  }

  async function signIn(input: { email: string; password: string; code?: string }): Promise<{ ok: true } | { error: string; twoStep?: true }> {
    await ready();
    if (input.code?.trim()) return finishTwoStep(input.code);
    const email = input.email.trim().toLowerCase();
    const ip = await clientIp();
    if (!allow(`signin:${ip}`, SIGN_IN_LIMIT.perIp, SIGN_IN_LIMIT.windowMs) || !allow(`signin:${ip}:${email}`, SIGN_IN_LIMIT.perEmail, SIGN_IN_LIMIT.windowMs)) {
      const [x] = await sql()`select id from core_users where app = ${cfg.app} and email = ${email} and not is_demo`;
      if (x) await audit(cfg.app, { action: "sign_in_limited", userId: x.id as string });
      return { error: "Too many sign-in attempts. Please wait 15 minutes and try again." };
    }
    const [u] = await sql()`select id, password_hash from core_users
      where app = ${cfg.app} and email = ${email} and not is_demo`;
    const ok = await verifyPassword(input.password, (u?.password_hash as string) ?? null);
    if (!u || !ok) {
      // Logged against the account (if it exists) so its owner can see attempts; the typed email is not stored.
      if (u) await audit(cfg.app, { action: "sign_in_failed", userId: u.id as string });
      return { error: "Email or password is wrong." };
    }
    const ws = await homeWorkspace(u.id as string);
    if (!ws) return { error: "This account has no workspace." };
    const [t] = await sql()`select totp_on from core_users where id = ${u.id}`;
    if (t?.totp_on) {
      // Password was right; the session starts only after the 6-digit code.
      const token = randomBytes(24).toString("base64url");
      await sql()`delete from core_mfa_pending where user_id = ${u.id} or expires_at < now()`;
      await sql()`insert into core_mfa_pending (token_hash, user_id, workspace_id, expires_at)
        values (${hashToken(token)}, ${u.id}, ${ws}, ${new Date(Date.now() + MFA_MINUTES * 60_000)})`;
      (await cookies()).set(mfaCookie, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MFA_MINUTES * 60 });
      return { error: "Enter the 6-digit code from your authenticator app.", twoStep: true as const };
    }
    await startSession(u.id as string, ws, SESSION_DAYS * 24);
    await audit(cfg.app, { action: "sign_in", userId: u.id as string, workspaceId: ws });
    return { ok: true as const };
  }

  async function finishTwoStep(code: string): Promise<{ ok: true } | { error: string; twoStep?: true }> {
    const jar = await cookies();
    const token = jar.get(mfaCookie)?.value;
    const again = { error: "That sign-in step expired. Please enter your email and password again." };
    if (!token) return again;
    const [p] = await sql()`update core_mfa_pending set tries = tries + 1 where token_hash = ${hashToken(token)} and expires_at > now()
      returning user_id, workspace_id, tries`;
    if (!p) { jar.delete(mfaCookie); return again; }
    const [u] = await sql()`select totp_secret from core_users where id = ${p.user_id} and totp_on`;
    if (!u || !verifyCode(u.totp_secret as string, code)) {
      await audit(cfg.app, { action: "two_step_failed", userId: p.user_id as string });
      if ((p.tries as number) >= 5) {
        await sql()`delete from core_mfa_pending where token_hash = ${hashToken(token)}`;
        jar.delete(mfaCookie);
        return { error: "Too many wrong codes. Please sign in again." };
      }
      return { error: "That code is not right. Check the time on your phone and try again.", twoStep: true as const };
    }
    await sql()`delete from core_mfa_pending where token_hash = ${hashToken(token)}`;
    jar.delete(mfaCookie);
    await startSession(p.user_id as string, p.workspace_id as string, SESSION_DAYS * 24);
    await audit(cfg.app, { action: "sign_in", userId: p.user_id as string, workspaceId: p.workspace_id as string, detail: "with two-step code" });
    return { ok: true as const };
  }

  async function signOut() {
    const jar = await cookies();
    const token = jar.get(cookieName)?.value;
    if (token) {
      const [s] = await sql()`delete from core_sessions where token_hash = ${hashToken(token)} returning user_id, workspace_id`;
      if (s) await audit(cfg.app, { action: "sign_out", userId: s.user_id as string, workspaceId: s.workspace_id as string });
    }
    jar.delete(cookieName);
  }

  /** Builds one sample workspace (user + workspace + the app's sample data) under the given demo email. */
  async function seedDemoWorkspace(email: string) {
    return sql().begin(async (tx) => {
      const [u] = await tx`insert into core_users (app, email, name, is_demo)
        values (${cfg.app}, ${email}, 'Alex Morgan', true) returning id`;
      const [w] = await tx`insert into core_workspaces (app, name, is_demo)
        values (${cfg.app}, 'Northwind Studio', true) returning id`;
      await tx`insert into core_members (workspace_id, user_id, role)
        values (${w.id}, ${u.id}, 'owner')`;
      const out = { userId: u.id as string, workspaceId: w.id as string };
      await cfg.seedDemo(tx as unknown as Sql, out);
      return out;
    });
  }

  /**
   * Takes a ready-made sample workspace from the pool, if a fresh one is waiting: two quick updates instead of
   * building the whole sample. Pool users have a `pool-…@demo.local` email; taking one renames it, so two visitors
   * can never get the same one (row lock + skip locked). The 24-hour clock starts now.
   */
  async function claimPooledDemo() {
    const db = sql();
    const [u] = await db`update core_users set email = ${`demo-${randomBytes(4).toString("hex")}@demo.local`}, created_at = now()
      where id = (select id from core_users where app = ${cfg.app} and is_demo and email like 'pool-%'
        and created_at > now() - make_interval(mins => ${DEMO_POOL_FRESH_MIN})
        order by created_at limit 1 for update skip locked)
      returning id`;
    if (!u) return null;
    const [m] = await db`update core_workspaces w set created_at = now() from core_members m
      where m.user_id = ${u.id} and w.id = m.workspace_id returning w.id`;
    return m ? { userId: u.id as string, workspaceId: m.id as string } : null;
  }

  /** Background work after a demo starts: drop expired demos, then top the pool back up for the next visitors. */
  async function tidyAndRefillDemos() {
    const db = sql();
    const expired = await db`select id from core_workspaces where app = ${cfg.app} and is_demo
      and created_at < now() - make_interval(hours => ${DEMO_HOURS})`;
    if (expired.length) {
      const ids = expired.map((r) => r.id as string);
      await cfg.cleanupDemo?.(ids).catch(() => {});
      await db`delete from core_workspaces where id = any(${ids}::uuid[])`;
    }
    await db`delete from core_users where app = ${cfg.app} and is_demo
      and created_at < now() - make_interval(hours => ${DEMO_HOURS})`;
    const [{ n }] = await db`select count(*)::int as n from core_users where app = ${cfg.app} and is_demo and email like 'pool-%'
      and created_at > now() - make_interval(mins => ${DEMO_POOL_FRESH_MIN})`;
    for (let i = Number(n); i < DEMO_POOL; i++) await seedDemoWorkspace(`pool-${randomBytes(6).toString("hex")}@demo.local`);
  }

  /**
   * Every visitor gets their own private sample workspace for 24 hours. A ready-made one is handed out when the pool
   * has one (fast); otherwise it is built now. Tidying and refilling the pool run after the response is sent.
   */
  async function startDemo() {
    await ready();
    const ids = (await claimPooledDemo()) ?? (await seedDemoWorkspace(`demo-${randomBytes(4).toString("hex")}@demo.local`));
    await startSession(ids.userId, ids.workspaceId, DEMO_HOURS);
    after(() => tidyAndRefillDemos().catch((e) => console.error("demo pool refill failed", e)));
  }

  /** Fills the demo pool ahead of the first click (called when a visitor opens the landing page). */
  async function warmDemo() {
    await ready();
    await tidyAndRefillDemos();
  }

  /**
   * "Download my data": the account, the workspace and every row of every table that belongs to the workspace
   * (any table with a workspace_id column). Secrets such as tokens and password hashes are never included.
   */
  async function exportAccount(s: Session) {
    const db = sql();
    const [user] = await db`select name, email, created_at from core_users where id = ${s.userId}`;
    const [ws] = await db`select name, created_at from core_workspaces where id = ${s.workspaceId}`;
    const members = await db`select u.name, u.email, m.role from core_members m join core_users u on u.id = m.user_id where m.workspace_id = ${s.workspaceId}`;
    const tables = await db`select table_name from information_schema.columns
      where column_name = 'workspace_id' and table_schema = current_schema() and table_name not like 'core\_%'
      group by table_name order by table_name`;
    const data: Record<string, unknown[]> = {};
    const SECRET = /(^|_)(token|secret|password|hash)(_|$)/;
    for (const t of tables) {
      const name = String(t.table_name);
      if (!/^[a-z_][a-z0-9_]*$/.test(name)) continue;
      const rows = await db.unsafe(`select * from "${name}" where workspace_id = $1`, [s.workspaceId]);
      data[name] = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, SECRET.test(k) ? "[hidden]" : v])));
    }
    await audit(cfg.app, { action: "data_export", userId: s.userId, workspaceId: s.workspaceId, detail: `${Object.keys(data).length} tables` });
    return {
      exported_at: new Date().toISOString(), app: cfg.app,
      note: "Uploaded files are listed by name; download the files themselves from the app.",
      account: user, workspace: ws, members, activity: await auditFor(cfg.app, s.userId, 200), data,
      feedback: await db`select kind, page, message, created_at from core_feedback where user_id = ${s.userId} order by created_at`,
      ai_ratings: await db`select feature, ref, source, rating, created_at from core_ai_ratings where user_id = ${s.userId} order by created_at`,
      notifications: await db`select kind, body, href, created_at, read_at from core_notifications where user_id = ${s.userId} order by created_at`,
      preferences: await db`select time_zone, muted, start_page from core_prefs where user_id = ${s.userId}`,
    };
  }

  /**
   * Deletes the account. Workspaces where this person is the only member are deleted with all their data and files;
   * in shared workspaces only the membership goes. Demo accounts reset on their own.
   */
  async function deleteAccount(confirm: string) {
    const s = await getSession();
    if (!s) return { error: "Please sign in again." };
    if (s.isDemo) return { error: "Demo workspaces cannot be deleted: they reset on their own after 24 hours." };
    if (confirm.trim() !== "DELETE") return { error: "Type DELETE (in capitals) to confirm." };
    const db = sql();
    const mine = await db`select m.workspace_id, (select count(*)::int from core_members x where x.workspace_id = m.workspace_id) as members
      from core_members m where m.user_id = ${s.userId}`;
    const solo = mine.filter((m) => (m.members as number) === 1).map((m) => m.workspace_id as string);
    if (solo.length) await cfg.cleanupDemo?.(solo).catch(() => {}); // remove stored files first
    await db.begin(async (tx) => {
      if (solo.length) await tx`delete from core_workspaces where id = any(${solo}::uuid[])`;
      await tx`delete from core_users where id = ${s.userId}`;
      await tx`delete from core_audit where app = ${cfg.app} and user_id = ${s.userId}`;
    });
    await audit(cfg.app, { action: "account_deleted", detail: `${solo.length} workspace${solo.length === 1 ? "" : "s"} removed` });
    (await cookies()).delete(cookieName);
    return { ok: true as const };
  }

  const activity = (s: Session) => auditFor(cfg.app, s.userId);

  // ---------- Team: members, invites, roles, workspaces ----------
  async function team(s: Session) {
    const db = sql();
    const members = await db`select u.id, u.name, u.email, u.is_demo, m.role from core_members m
      join core_users u on u.id = m.user_id where m.workspace_id = ${s.workspaceId}
      order by array_position(array['owner','admin','member','viewer'], m.role), u.name`;
    const invites = canManage(s.role) ? await db`select token_hash as id, email, role, expires_at from core_invites
      where workspace_id = ${s.workspaceId} and accepted_at is null and expires_at > now() order by created_at desc` : [];
    const workspaces = await db`select w.id, w.name, m.role from core_members m join core_workspaces w on w.id = m.workspace_id
      where m.user_id = ${s.userId} order by m.joined_at`;
    return {
      members: members as unknown as { id: string; name: string; email: string; is_demo: boolean; role: Role }[],
      invites: invites as unknown as { id: string; email: string; role: Role; expires_at: Date }[],
      workspaces: workspaces as unknown as { id: string; name: string; role: Role }[],
    };
  }

  /** Creates an invite link (shown once; sending it by email is switched on at launch). */
  async function invite(email: string, role: string): Promise<{ ok: true; link: string } | { error: string }> {
    const s = await requireSession();
    if (!canManage(s.role)) return { error: "Only owners and admins can invite teammates." };
    if (s.isDemo) return { error: "Invites are off in the demo workspace. Create a free account to invite your team." };
    const e = email.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) return { error: "Please enter a valid email." };
    if (!(INVITE_ROLES as readonly string[]).includes(role)) return { error: "Choose a role." };
    if (!allow(`invite:${s.workspaceId}`, 30, 3600_000)) return { error: "Too many invites in one hour. Please wait a little." };
    const db = sql();
    const [already] = await db`select 1 from core_members m join core_users u on u.id = m.user_id where m.workspace_id = ${s.workspaceId} and u.email = ${e}`;
    if (already) return { error: "That person is already in this workspace." };
    await db`delete from core_invites where workspace_id = ${s.workspaceId} and email = ${e} and accepted_at is null`;
    const token = randomBytes(24).toString("base64url");
    await db`insert into core_invites (token_hash, workspace_id, email, role, invited_by, expires_at)
      values (${hashToken(token)}, ${s.workspaceId}, ${e}, ${role}, ${s.userId}, ${new Date(Date.now() + INVITE_DAYS * 86400_000)})`;
    await audit(cfg.app, { action: "member_invited", userId: s.userId, workspaceId: s.workspaceId, detail: role });
    return { ok: true as const, link: `${await origin()}/invite/${token}` };
  }

  async function revokeInvite(id: string) {
    const s = await requireSession();
    if (!canManage(s.role)) return { error: "Only owners and admins can cancel invites." };
    await sql()`delete from core_invites where token_hash = ${id} and workspace_id = ${s.workspaceId} and accepted_at is null`;
    await audit(cfg.app, { action: "invite_revoked", userId: s.userId, workspaceId: s.workspaceId });
    return { ok: true as const };
  }

  /** Change a member's role, or remove them (role = "remove"). Rules in roles.ts. */
  async function setRole(userId: string, role: string): Promise<{ ok: true } | { error: string }> {
    const s = await requireSession();
    const next = role === "remove" ? null : isRole(role) ? role : undefined;
    if (next === undefined) return { error: "Choose a role." };
    return sql().begin(async (tx) => {
      const rows = await tx`select user_id, role from core_members where workspace_id = ${s.workspaceId} for update`;
      const target = rows.find((r) => r.user_id === userId);
      if (!target) return { error: "That person is not in this workspace." };
      const why = teamChange({ actor: s.role, actorIsTarget: userId === s.userId, target: target.role as string, next, owners: rows.filter((r) => r.role === "owner").length });
      if (why) return { error: why };
      if (next === null) {
        await tx`delete from core_members where workspace_id = ${s.workspaceId} and user_id = ${userId}`;
        await tx`delete from core_sessions where workspace_id = ${s.workspaceId} and user_id = ${userId}`;
      } else await tx`update core_members set role = ${next} where workspace_id = ${s.workspaceId} and user_id = ${userId}`;
      await tx`insert into core_audit (app, workspace_id, user_id, action, detail)
        values (${cfg.app}, ${s.workspaceId}, ${s.userId}, ${next === null ? "member_removed" : "role_changed"}, ${next ?? ""})`;
      return { ok: true as const };
    });
  }

  async function inviteInfo(token: string) {
    await ready();
    const [i] = await sql()`select i.email, i.role, w.name as workspace from core_invites i join core_workspaces w on w.id = i.workspace_id
      where i.token_hash = ${hashToken(token)} and i.accepted_at is null and i.expires_at > now()`;
    if (!i) return null;
    const [u] = await sql()`select 1 from core_users where app = ${cfg.app} and email = ${i.email} and not is_demo`;
    return { email: i.email as string, role: i.role as Role, workspace: i.workspace as string, hasAccount: !!u };
  }

  /** Accept an invite: new people create an account; existing people confirm with their password. */
  async function acceptInvite(token: string, input: { name: string; password: string }): Promise<{ ok: true; signIn?: boolean } | { error: string }> {
    await ready();
    if (!allow(`accept:${await clientIp()}`, 20, 15 * 60_000)) return { error: "Too many attempts. Please wait 15 minutes." };
    const db = sql();
    const [i] = await db`select workspace_id, email, role from core_invites where token_hash = ${hashToken(token)} and accepted_at is null and expires_at > now()`;
    if (!i) return { error: "This invite has expired or was already used. Ask for a new one." };
    const [u] = await db`select id, password_hash, totp_on from core_users where app = ${cfg.app} and email = ${i.email} and not is_demo`;
    if (u && !(await verifyPassword(input.password, (u.password_hash as string) ?? null))) return { error: "That password is not right for this account." };
    let v: ReturnType<typeof validateSignup> | null = null;
    if (!u) {
      v = validateSignup({ name: input.name, email: i.email as string, password: input.password });
      if ("error" in v) return { error: v.error! };
    }
    const hash = v && !("error" in v) ? await hashPassword(v.password) : null;
    const userId = await db.begin(async (tx) => {
      const used = await tx`update core_invites set accepted_at = now() where token_hash = ${hashToken(token)} and accepted_at is null returning 1`;
      if (!used.length) return null;
      let id = u?.id as string | undefined;
      if (!id && v && !("error" in v)) {
        const [n] = await tx`insert into core_users (app, email, name, password_hash) values (${cfg.app}, ${v.email}, ${v.name}, ${hash}) returning id`;
        id = n.id as string;
      }
      await tx`insert into core_members (workspace_id, user_id, role) values (${i.workspace_id}, ${id!}, ${i.role})
        on conflict (workspace_id, user_id) do nothing`;
      return id!;
    });
    if (!userId) return { error: "This invite was already used." };
    await audit(cfg.app, { action: "member_joined", userId, workspaceId: i.workspace_id as string, detail: i.role as string });
    if (u?.totp_on) return { ok: true as const, signIn: true }; // two-step accounts sign in with their code
    await startSession(userId, i.workspace_id as string, SESSION_DAYS * 24);
    return { ok: true as const };
  }

  async function switchWorkspace(workspaceId: string) {
    const s = await requireSession();
    const [m] = await sql()`select 1 from core_members where user_id = ${s.userId} and workspace_id = ${workspaceId}`;
    if (!m) return { error: "You are not a member of that workspace." };
    const token = (await cookies()).get(cookieName)?.value;
    if (token) await sql()`update core_sessions set workspace_id = ${workspaceId} where token_hash = ${hashToken(token)}`;
    await audit(cfg.app, { action: "workspace_switched", userId: s.userId, workspaceId });
    return { ok: true as const };
  }

  // ---------- Password reset ----------
  /**
   * Always answers the same way, so nobody can test which emails have accounts. There is no email service yet:
   * outside production the link is returned so it can be used; in production the page says email is not set up.
   */
  async function requestReset(email: string): Promise<{ ok: true; devLink?: string } | { error: string }> {
    await ready();
    if (!allow(`reset:${await clientIp()}`, 5, 15 * 60_000)) return { error: "Too many requests. Please wait 15 minutes." };
    const e = email.trim().toLowerCase();
    const [u] = await sql()`select id from core_users where app = ${cfg.app} and email = ${e} and not is_demo`;
    if (!u) return { ok: true as const };
    const token = randomBytes(24).toString("base64url");
    await sql()`delete from core_resets where user_id = ${u.id}`;
    await sql()`insert into core_resets (token_hash, user_id, expires_at) values (${hashToken(token)}, ${u.id}, ${new Date(Date.now() + RESET_MINUTES * 60_000)})`;
    await audit(cfg.app, { action: "password_reset_requested", userId: u.id as string });
    return { ok: true as const, devLink: process.env.NODE_ENV === "production" ? undefined : `${await origin()}/reset/${token}` };
  }

  async function resetValid(token: string) {
    await ready();
    const [r] = await sql()`select 1 from core_resets where token_hash = ${hashToken(token)} and used_at is null and expires_at > now()`;
    return !!r;
  }

  async function resetPassword(token: string, password: string): Promise<{ ok: true } | { error: string }> {
    await ready();
    if (password.length < 8) return { error: "Password needs at least 8 characters." };
    const db = sql();
    const [r] = await db`update core_resets set used_at = now() where token_hash = ${hashToken(token)} and used_at is null and expires_at > now() returning user_id`;
    if (!r) return { error: "This reset link has expired or was already used. Ask for a new one." };
    await db`update core_users set password_hash = ${await hashPassword(password)} where id = ${r.user_id}`;
    await db`delete from core_sessions where user_id = ${r.user_id}`; // signs out everywhere
    await audit(cfg.app, { action: "password_reset", userId: r.user_id as string });
    return { ok: true as const };
  }

  // ---------- Two-step sign-in ----------
  async function twoStepOn(s: Session) {
    const [u] = await sql()`select totp_on from core_users where id = ${s.userId}`;
    return !!u?.totp_on;
  }

  /** Makes a new secret; it is not active until a code proves the authenticator app has it. */
  async function twoStepStart(): Promise<{ ok: true; secret: string; url: string } | { error: string }> {
    const s = await requireSession();
    if (s.isDemo) return { error: "Two-step sign-in is off in the demo. Create a free account to use it." };
    if (await twoStepOn(s)) return { error: "Two-step sign-in is already on." };
    const secret = newSecret();
    await sql()`update core_users set totp_secret = ${secret} where id = ${s.userId}`;
    return { ok: true as const, secret, url: otpauthUrl(secret, cfg.app, s.email) };
  }

  async function twoStepConfirm(code: string, turnOn: boolean): Promise<{ ok: true } | { error: string }> {
    const s = await requireSession();
    if (!allow(`2step:${s.userId}`, 10, 15 * 60_000)) return { error: "Too many tries. Please wait 15 minutes." };
    const [u] = await sql()`select totp_secret from core_users where id = ${s.userId}`;
    if (!u?.totp_secret) return { error: "Start the set-up first." };
    if (!verifyCode(u.totp_secret as string, code)) return { error: "That code is not right. Check the time on your phone and try again." };
    if (turnOn) await sql()`update core_users set totp_on = true where id = ${s.userId}`;
    else await sql()`update core_users set totp_on = false, totp_secret = null where id = ${s.userId}`;
    await audit(cfg.app, { action: turnOn ? "two_step_on" : "two_step_off", userId: s.userId, workspaceId: s.workspaceId });
    return { ok: true as const };
  }

  return {
    app: cfg.app, ready, getSession, requireSession, requireEditor, signUp, signIn, signOut, startDemo, warmDemo, cookieName, exportAccount, deleteAccount, activity,
    team, invite, revokeInvite, setRole, inviteInfo, acceptInvite, switchWorkspace,
    requestReset, resetValid, resetPassword, twoStepOn, twoStepStart, twoStepConfirm,
  };
}
