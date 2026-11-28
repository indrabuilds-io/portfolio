"use client";

import { startTransition, useActionState, useState } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";
import { createProjectAction, markSharedAction, saveAccessAction, saveBrandAction } from "@/app/actions.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
/** Submit without React 19's automatic reset, so a refused save keeps what was typed. */
const keep = (run: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  startTransition(() => run(fd));
};
const Status = ({ s, ok }: { s: St; ok: string }) =>
  s?.error ? <p className="form-error" role="alert">{s.error}</p> : s?.ok ? <p className="form-ok" role="status"><Icon name="check" size={14} /> {ok}</p> : null;

export function ProjectForm({ clientId, kits, back }: { clientId: string; kits: { key: string; name: string; detail: string }[]; back?: "setup" }) {
  const [state, run, pending] = useActionState(createProjectAction, undefined);
  return (
    <form className="stack" style={{ gap: 10 }} aria-label="New project" onSubmit={keep(run)}>
      <input type="hidden" name="clientId" value={clientId} />
      {back && <input type="hidden" name="back" value={back} />}
      <label className="field"><span className="label">Project name</span>
        <input className="input" name="name" required maxLength={80} placeholder="e.g. Website redesign" defaultValue={state?.values?.name} /></label>
      <fieldset className="kit-pick">
        <legend className="label">Start from</legend>
        {kits.map((k, i) => (
          <label key={k.key} className="kit">
            <input type="radio" name="kit" value={k.key} defaultChecked={(state?.values?.kit ?? kits[0]!.key) === k.key || (!state && i === 0)} />
            <span><strong>{k.name}</strong><span className="faint">{k.detail}</span></span>
          </label>
        ))}
      </fieldset>
      <Status s={state} ok="Project started." />
      <div><button className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Starting…" : "Start project"}</button></div>
    </form>
  );
}

export function AccessForm({ clientId, restricted, canApprove, members, canManage }: {
  clientId: string; restricted: boolean; canApprove: boolean; canManage: boolean;
  members: { id: string; name: string; role: string; granted: boolean }[];
}) {
  const [state, run, pending] = useActionState(saveAccessAction, undefined);
  const [who, setWho] = useState(restricted ? "chosen" : "all");
  const others = members.filter((m) => m.role !== "owner" && m.role !== "admin");
  return (
    <form className="stack" style={{ gap: 14 }} aria-label="Access" onSubmit={keep(run)}>
      <input type="hidden" name="clientId" value={clientId} />
      <fieldset className="stack" style={{ gap: 6 }} disabled={!canManage}>
        <legend className="label">Who in your team can see this client</legend>
        <label className="row" style={{ gap: 8 }}><input type="radio" name="who" value="all" checked={who === "all"} onChange={() => setWho("all")} /> Everyone in the team</label>
        <label className="row" style={{ gap: 8 }}><input type="radio" name="who" value="chosen" checked={who === "chosen"} onChange={() => setWho("chosen")} /> Only owners, admins and the people I choose</label>
        {who === "chosen" && (
          <div className="stack" style={{ gap: 4, paddingLeft: 24 }} role="group" aria-label="Teammates with access">
            {others.length === 0 ? <p className="faint" style={{ margin: 0, fontSize: 13 }}>No members or viewers in the team yet: only owners and admins will see it.</p>
              : others.map((m) => (
                <label key={m.id} className="row" style={{ gap: 8 }}><input type="checkbox" name="member" value={m.id} defaultChecked={m.granted} /> {m.name} <span className="faint">({m.role})</span></label>
              ))}
          </div>
        )}
      </fieldset>
      <fieldset className="stack" style={{ gap: 6 }} disabled={!canManage}>
        <legend className="label">What the client can do in their portal</legend>
        <label className="row" style={{ gap: 8 }}><input type="radio" name="portal" value="approve" defaultChecked={canApprove} /> View, upload and approve work</label>
        <label className="row" style={{ gap: 8 }}><input type="radio" name="portal" value="view" defaultChecked={!canApprove} /> View and upload only (no approvals)</label>
      </fieldset>
      {canManage ? (
        <>
          <Status s={state} ok="Access saved." />
          <div><button className="btn btn-primary btn-sm" disabled={pending}>Save access</button></div>
        </>
      ) : <p className="faint" style={{ margin: 0, fontSize: 13 }}>Only owners and admins can change access.</p>}
    </form>
  );
}

export function BrandForm({ name, accent, hasLogo, workspace }: { name: string; accent: string; hasLogo: boolean; workspace: string }) {
  const [state, run, pending] = useActionState(saveBrandAction, undefined);
  const [color, setColor] = useState(state?.values?.accent ?? accent);
  return (
    <form className="card card-pad stack" style={{ gap: 14 }} aria-label="Agency brand" onSubmit={keep(run)} encType="multipart/form-data">
      <label className="field"><span className="label">Agency name clients see</span>
        <input className="input" name="name" maxLength={60} defaultValue={state?.values?.name ?? name} placeholder={workspace} /></label>
      <label className="field"><span className="label">Accent colour</span>
        <span className="row" style={{ gap: 8 }}>
          <input type="color" name="accent" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Accent colour" style={{ width: 48, height: 34, padding: 0, border: 0 }} />
          <code>{color}</code>
        </span></label>
      <label className="field"><span className="label">Logo (PNG, JPEG or WebP, up to 300 KB)</span>
        <input className="input" type="file" name="logo" accept="image/png,image/jpeg,image/webp" aria-label="Logo file" /></label>
      {hasLogo && <label className="row" style={{ gap: 8 }}><input type="checkbox" name="removeLogo" value="1" /> Remove the current logo</label>}
      <Status s={state} ok="Brand saved. Client portals use it now." />
      <div><button className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Saving…" : "Save brand"}</button></div>
    </form>
  );
}

/** The welcome note: copying it marks the "send the link" step done (the agency sends it themselves). */
export function WelcomeNote({ clientId, text }: { clientId: string; text: string }) {
  const [done, setDone] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(text).catch(() => {});
    startTransition(async () => { await markSharedAction(clientId); setDone(true); });
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <textarea className="textarea" readOnly rows={9} value={text} aria-label="Welcome note" />
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={copy}><Icon name="file" size={14} /> {done ? "Copied: now send it" : "Copy welcome note"}</button>
      </div>
    </div>
  );
}
