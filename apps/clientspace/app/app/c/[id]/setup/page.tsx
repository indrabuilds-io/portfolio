import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { AccessForm, ProjectForm, WelcomeNote } from "@/components/g8-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { accessFor, getBrand, listProjects, setupState } from "@/lib/g8.ts";
import { KITS, brandName, canManageAccess, setupSteps, welcomeNote } from "@/lib/g8-rules.ts";
import { getClient } from "@/lib/portal.ts";

export const metadata = { title: "Set up client" };

function Step({ n, k, st, children }: { n: number; k: string; st: ReturnType<typeof setupSteps>; children: React.ReactNode }) {
  const step = st.steps.find((x) => x.key === k)!;
  return (
    <section className={`card card-pad stack setup-step ${step.done ? "done" : st.next === k ? "next" : ""}`} aria-label={`Step ${n}: ${step.title}`} style={{ gap: 12 }}>
      <div className="row" style={{ gap: 10 }}>
        <span className={`step-dot ${step.done ? "on" : ""}`} aria-hidden>{step.done ? <Icon name="check" size={14} /> : n}</span>
        <h2 style={{ fontSize: 17, margin: 0, flex: 1 }}>{step.title}</h2>
        {step.done && <span className="badge badge-ok">Done</span>}
      </div>
      {children}
    </section>
  );
}

/** Client onboarding (G8): first project from a kit → access → welcome note with the link → the client opens it. */
export default async function Setup({ params }: { params: Promise<{ id: string }> }) {
  const s = await auth.requireSession();
  const c = await getClient(s.workspaceId, (await params).id);
  if (!c) notFound();
  const [state, access, projects, brand] = await Promise.all([setupState(s.workspaceId, c.id), accessFor(s.workspaceId, c.id), listProjects(c.id), getBrand(s.workspaceId)]);
  if (!state) notFound();
  const st = setupSteps(state);
  const h = await headers();
  const link = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/portal/${c.portal_token}`;
  const kits = Object.entries(KITS).map(([key, k]) => ({
    key, name: k.name, detail: k.milestones.length ? `${k.milestones.length} milestones, asks for ${k.requests.length} files` : "Start empty",
  }));
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 760 }}>
      <div className="row between" style={{ gap: 12, flexWrap: "wrap" }}>
        <div className="row" style={{ gap: 12 }}>
          <Link href={`/app/c/${c.id}`} className="btn btn-ghost btn-icon" aria-label={`Back to ${c.name}`}><Icon name="arrowLeft" /></Link>
          <div>
            <h1 className="page-title" style={{ fontSize: 26 }}>Set up {c.name}</h1>
            <p className="faint" role="status">{st.done} of {st.total} steps done</p>
          </div>
        </div>
        <Link href={`/app/c/${c.id}`} className="btn">{st.done === st.total ? "Open client space" : "Skip for now"}</Link>
      </div>
      <div className="progress" aria-hidden><span style={{ width: `${Math.round((st.done / st.total) * 100)}%` }} /></div>

      <Step n={1} k="project" st={st}>
        {projects.length > 0 && (
          <ul className="faint" style={{ margin: 0 }}>{projects.map((p) => <li key={p.id}>{p.name}: {p.milestones} milestones</li>)}</ul>
        )}
        {projects.length === 0 ? <ProjectForm clientId={c.id} kits={kits} back="setup" />
          : <details><summary className="btn btn-sm">Add another project</summary><div style={{ marginTop: 10 }}><ProjectForm clientId={c.id} kits={kits} back="setup" /></div></details>}
      </Step>

      <Step n={2} k="access" st={st}>
        <AccessForm clientId={c.id} restricted={access.restricted} canApprove={access.canApprove} members={access.members} canManage={canManageAccess(s.role)} />
      </Step>

      <Step n={3} k="share" st={st}>
        <p className="faint" style={{ margin: 0, fontSize: 13 }}>Nothing is emailed for you. Copy the note and send it from your own email.</p>
        <WelcomeNote clientId={c.id} text={welcomeNote(c.contact_name, brandName(brand, s.workspaceName), s.name, link, access.canApprove)} />
      </Step>

      <Step n={4} k="welcome" st={st}>
        <p className="faint" style={{ margin: 0, fontSize: 13 }}>
          {state.welcomed ? `${c.contact_name} has opened the portal.` : `Waiting for ${c.contact_name.split(" ")[0]} to open the link. You will see it here and in Activity.`}
        </p>
      </Step>
    </div>
  );
}
