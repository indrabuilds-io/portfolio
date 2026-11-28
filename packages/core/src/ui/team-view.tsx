import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import type { Session } from "../auth.ts";
import { canManage, ROLE_TEXT, type Role } from "../roles.ts";
import { SubmitButton } from "./client.tsx";
import { Icon } from "./icons.tsx";
import { BrandMark, type Brand } from "./shell.tsx";
import { AcceptInviteForm, ForgotForm, InviteForm, ResetForm, RevokeForm, RoleForm, TwoStepPanel } from "./team.tsx";

type Res = { error?: string; ok?: boolean; link?: string; secret?: string; url?: string; devLink?: string; done?: boolean; now?: "on" | "off" } | undefined;
type Act = (s: Res, fd: FormData) => Promise<Res>;

export type TeamActions = {
  invite: Act; revoke: Act; setRole: Act; twoStepStart: Act; twoStepConfirm: Act;
  switchWorkspace: (fd: FormData) => Promise<void>;
};

type TeamData = {
  members: { id: string; name: string; email: string; is_demo: boolean; role: Role }[];
  invites: { id: string; email: string; role: Role; expires_at: Date }[];
  workspaces: { id: string; name: string; role: Role }[];
};

const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(d));

/** Team members, roles, invites and workspace switching — shown on every app's Account page. */
export function TeamSection({ session, data, actions }: { session: Session; data: TeamData; actions: TeamActions }) {
  const manage = canManage(session.role);
  return (
    <section className="card card-pad stack" aria-label="Team" style={{ gridColumn: "1 / -1" }}>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <h2 style={{ fontSize: 16 }}>Team</h2>
        <span className="faint" style={{ fontSize: 13 }}>{data.members.length} {data.members.length === 1 ? "person" : "people"} in {session.workspaceName}</span>
      </div>
      <ul className="acct-log" aria-label="Members">
        {data.members.map((m) => (
          <li key={m.id} style={{ alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <span><strong>{m.name}</strong>{m.id === session.userId ? " (you)" : ""} <span className="faint">· {m.is_demo ? "demo account" : m.email}</span></span>
            {manage && !m.is_demo
              ? <RoleForm action={actions.setRole} userId={m.id} role={m.role} name={m.name} canOwner={session.role === "owner"} />
              : <span className="faint" style={{ textTransform: "capitalize" }}>{m.role}</span>}
          </li>
        ))}
      </ul>
      {manage && (
        <>
          {data.invites.length > 0 && (
            <ul className="acct-log" aria-label="Open invites">
              {data.invites.map((i) => (
                <li key={i.id} style={{ alignItems: "center" }}>
                  <span>{i.email} <span className="faint">· invited as {i.role} · link valid until {day(i.expires_at)}</span></span>
                  <RevokeForm action={actions.revoke} id={i.id} email={i.email} />
                </li>
              ))}
            </ul>
          )}
          <InviteForm action={actions.invite} />
        </>
      )}
      <details>
        <summary className="faint" style={{ cursor: "pointer" }}>What each role can do</summary>
        <dl className="acct-dl" style={{ marginTop: 8 }}>
          {(Object.keys(ROLE_TEXT) as Role[]).map((r) => <Fragment key={r}><dt style={{ textTransform: "capitalize" }}>{r}</dt><dd>{ROLE_TEXT[r]}</dd></Fragment>)}
        </dl>
      </details>
      {data.workspaces.length > 1 && (
        <div className="stack" style={{ gap: 6 }}>
          <span className="label">Your workspaces</span>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {data.workspaces.map((w) => w.id === session.workspaceId
              ? <span key={w.id} className="btn btn-sm" aria-current="true"><Icon name="check" size={14} /> {w.name}</span>
              : <form key={w.id} action={actions.switchWorkspace}><input type="hidden" name="workspace" value={w.id} />
                  <SubmitButton className="btn btn-sm btn-ghost" pending="Switching…">Switch to {w.name}</SubmitButton></form>)}
          </div>
        </div>
      )}
    </section>
  );
}

export function SecuritySection({ on, actions, demo }: { on: boolean; actions: TeamActions; demo: boolean }) {
  return (
    <section className="card card-pad stack" aria-label="Sign-in security">
      <h2 style={{ fontSize: 16 }}>Two-step sign-in</h2>
      {demo ? <p className="faint" style={{ margin: 0 }}>Not available in the demo workspace.</p>
        : <TwoStepPanel on={on} start={actions.twoStepStart} confirm={actions.twoStepConfirm} />}
    </section>
  );
}

/** Small centred card for the forgot / reset / invite pages. */
function Card({ brand, title, sub, children }: { brand: Brand; title: string; sub?: string; children: ReactNode }) {
  return (
    <main className="auth-wrap" id="main" tabIndex={-1}>
      <div className="card auth-card">
        <Link href="/" className="row" style={{ fontWeight: 700 }}>
          <BrandMark brand={brand} />{brand.name}
        </Link>
        <div><h1>{title}</h1>{sub && <p className="muted" style={{ marginTop: 4 }}>{sub}</p>}</div>
        {children}
        <p className="faint" style={{ textAlign: "center" }}><Link href="/login" style={{ color: "var(--accent-text)", fontWeight: 600 }}>Back to sign in</Link></p>
      </div>
    </main>
  );
}

export function ForgotPage({ brand, action }: { brand: Brand; action: Act }) {
  return <Card brand={brand} title="Forgot your password?" sub="Enter your email and we'll make a link to choose a new one."><ForgotForm action={action} /></Card>;
}

export function ResetPage({ brand, action, token, valid }: { brand: Brand; action: Act; token: string; valid: boolean }) {
  return valid
    ? <Card brand={brand} title="Choose a new password" sub="You will be signed out on every device."><ResetForm action={action} token={token} /></Card>
    : <Card brand={brand} title="This link has expired" sub="Reset links work once, for one hour."><Link href="/forgot" className="btn btn-primary btn-lg">Ask for a new link</Link></Card>;
}

export function InvitePage({ brand, action, token, info }: {
  brand: Brand; action: Act; token: string; info: { email: string; role: Role; workspace: string; hasAccount: boolean } | null;
}) {
  if (!info) return <Card brand={brand} title="This invite has expired" sub="Invites work once, for 7 days. Ask the person who invited you for a new link."><span /></Card>;
  return (
    <Card brand={brand} title={`Join ${info.workspace}`} sub={`You were invited as ${info.role} with ${info.email}.`}>
      <p className="faint" style={{ margin: 0 }}>{info.hasAccount ? "You already have an account: confirm with your password." : "Create your account to join."} {ROLE_TEXT[info.role]}.</p>
      <AcceptInviteForm action={action} token={token} hasAccount={info.hasAccount} />
    </Card>
  );
}
