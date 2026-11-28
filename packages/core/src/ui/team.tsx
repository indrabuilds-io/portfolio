"use client";

import { useActionState, useState } from "react";
import { Icon } from "./icons.tsx";
import { SubmitButton } from "./client.tsx";

type Res = { error?: string; ok?: boolean; link?: string; secret?: string; url?: string; devLink?: string; done?: boolean; now?: "on" | "off" } | undefined;
type Act = (s: Res, fd: FormData) => Promise<Res>;

function Msg({ s }: { s: Res }) {
  if (s?.error) return <p className="form-error" role="alert">{s.error}</p>;
  return null;
}

function CopyLink({ link, label }: { link: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <span className="label">{label}</span>
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <input className="input" readOnly value={link} aria-label={label} style={{ flex: "1 1 260px", fontFamily: "var(--mono, monospace)", fontSize: 12 }} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn" onClick={() => { void navigator.clipboard?.writeText(link); setCopied(true); }}>
          <Icon name="check" size={15} /> {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

/** Invite a teammate: makes a link the owner sends themselves (email sending is switched on at launch). */
export function InviteForm({ action }: { action: Act }) {
  const [s, act] = useActionState(action, undefined);
  return (
    <form action={act} className="stack" style={{ gap: 8 }} aria-label="Invite a teammate" key={s?.link ?? "new"}>
      <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label className="field" style={{ flex: "1 1 200px" }}><span className="label">Email</span>
          <input className="input" name="email" type="email" required aria-label="Teammate email" /></label>
        <label className="field"><span className="label">Role</span>
          <select className="input" name="role" defaultValue="member" aria-label="Role for the invite">
            <option value="admin">Admin</option><option value="member">Member</option><option value="viewer">Viewer</option>
          </select></label>
        <SubmitButton pending="Creating…"><Icon name="plus" size={15} /> Invite</SubmitButton>
      </div>
      <Msg s={s} />
      {s?.link && <>
        <CopyLink link={s.link} label="Invite link (valid 7 days)" />
        <p className="faint" style={{ margin: 0 }}>Send this link to your teammate. Email sending is switched on at launch, so for now you share it yourself.</p>
      </>}
    </form>
  );
}

export function RoleForm({ action, userId, role, name, canOwner }: { action: Act; userId: string; role: string; name: string; canOwner: boolean }) {
  const [s, act] = useActionState(action, undefined);
  return (
    <form action={act} className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-label={`Role of ${name}`} key={role}>
      <input type="hidden" name="user" value={userId} />
      <select className="input" name="role" defaultValue={role} aria-label={`Role for ${name}`} style={{ width: "auto" }}>
        {canOwner && <option value="owner">Owner</option>}
        {!canOwner && role === "owner" && <option value="owner">Owner</option>}
        <option value="admin">Admin</option><option value="member">Member</option><option value="viewer">Viewer</option>
        <option value="remove">Remove from workspace</option>
      </select>
      <SubmitButton className="btn btn-sm" pending="Saving…">Save</SubmitButton>
      <Msg s={s} />
    </form>
  );
}

export function RevokeForm({ action, id, email }: { action: Act; id: string; email: string }) {
  const [s, act] = useActionState(action, undefined);
  return (
    <form action={act} aria-label={`Cancel invite for ${email}`}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton className="btn btn-sm btn-ghost" pending="…">Cancel invite</SubmitButton>
      <Msg s={s} />
    </form>
  );
}

/** Two-step sign-in: start → add the key to an authenticator app → confirm with a code. */
export function TwoStepPanel({ on, start, confirm }: { on: boolean; start: Act; confirm: Act }) {
  const [st, doStart] = useActionState(start, undefined);
  const [cf, doConfirm] = useActionState(confirm, undefined);
  if (cf?.done) return <p className="muted" role="status" style={{ margin: 0 }}>{cf.now === "off" ? "Two-step sign-in is now off." : "Two-step sign-in is on. Next time you sign in, enter the code from your app."}</p>;
  if (on) return (
    <form action={doConfirm} className="stack" style={{ gap: 8 }} aria-label="Turn off two-step sign-in">
      <p className="muted" style={{ margin: 0 }}><strong>On.</strong> Signing in needs your password and a 6-digit code from your authenticator app.</p>
      <input type="hidden" name="mode" value="off" />
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <input className="input" name="otp" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" aria-label="Code to turn off" style={{ maxWidth: 160 }} required />
        <SubmitButton className="btn" pending="Checking…">Turn off</SubmitButton>
      </div>
      <Msg s={cf} />
    </form>
  );
  return (
    <div className="stack" style={{ gap: 8 }}>
      <p className="muted" style={{ margin: 0 }}>Add a 6-digit code from an authenticator app (Google Authenticator, 1Password, Authy…) to every sign-in.</p>
      {!st?.secret ? (
        <form action={doStart}><SubmitButton className="btn" pending="Preparing…"><Icon name="shield" size={15} /> Set up two-step sign-in</SubmitButton><Msg s={st} /></form>
      ) : (
        <form action={doConfirm} className="stack" style={{ gap: 8 }} aria-label="Confirm two-step sign-in">
          <CopyLink link={st.secret} label="Setup key — type it into your authenticator app" />
          <a href={st.url} className="faint" style={{ fontSize: 13 }}>On this phone? Open the authenticator app directly</a>
          <input type="hidden" name="mode" value="on" />
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <input className="input" name="otp" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" aria-label="Code from the app" style={{ maxWidth: 160 }} required />
            <SubmitButton pending="Checking…">Turn on</SubmitButton>
          </div>
          <Msg s={cf} />
        </form>
      )}
    </div>
  );
}

/** Forgot password: same answer whether or not the email has an account. */
export function ForgotForm({ action }: { action: Act }) {
  const [s, act] = useActionState(action, undefined);
  if (s?.done) return (
    <div className="stack" role="status">
      <p className="muted" style={{ margin: 0 }}>If an account uses that email, a reset link is ready. It works for one hour.</p>
      {s.devLink ? <CopyLink link={s.devLink} label="Reset link (shown here because email is not connected yet)" />
        : <p className="faint" style={{ margin: 0 }}>Email sending is switched on at launch. Until then, ask the workspace owner for help.</p>}
    </div>
  );
  return (
    <form action={act} className="stack" aria-label="Reset password">
      <label className="field"><span className="label">Email</span><input className="input" name="email" type="email" autoComplete="email" required aria-label="Email" /></label>
      <Msg s={s} />
      <SubmitButton className="btn btn-primary btn-lg" pending="Please wait…">Get a reset link</SubmitButton>
    </form>
  );
}

export function ResetForm({ action, token }: { action: Act; token: string }) {
  const [s, act] = useActionState(action, undefined);
  return (
    <form action={act} className="stack" aria-label="Choose a new password">
      <input type="hidden" name="token" value={token} />
      <label className="field"><span className="label">New password</span>
        <input className="input" name="password" type="password" minLength={8} autoComplete="new-password" required aria-label="New password" /></label>
      <Msg s={s} />
      <SubmitButton className="btn btn-primary btn-lg" pending="Saving…">Save new password</SubmitButton>
    </form>
  );
}

export function AcceptInviteForm({ action, token, hasAccount }: { action: Act; token: string; hasAccount: boolean }) {
  const [s, act] = useActionState(action, undefined);
  return (
    <form action={act} className="stack" aria-label="Accept invite">
      <input type="hidden" name="token" value={token} />
      {!hasAccount && <label className="field"><span className="label">Your name</span>
        <input className="input" name="fullname" autoComplete="name" required aria-label="Your name" /></label>}
      <label className="field"><span className="label">{hasAccount ? "Your password" : "Choose a password"}</span>
        <input className="input" name="password" type="password" minLength={hasAccount ? undefined : 8} autoComplete={hasAccount ? "current-password" : "new-password"} required aria-label="Password" /></label>
      <Msg s={s} />
      <SubmitButton className="btn btn-primary btn-lg" pending="Joining…">Join the workspace</SubmitButton>
    </form>
  );
}
