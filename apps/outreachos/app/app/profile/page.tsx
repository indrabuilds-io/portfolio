import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { AddSkillForm, ProfileForm, ProjectForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { getProfile, listProjects, listSkills } from "@/lib/data.ts";
import { deleteSkillAction, updateSkillAction } from "../../actions.ts";
import { DailyLimitForm } from "@/components/g15-forms.tsx";
import { appliedToday, dailyLimit } from "@/lib/g15.ts";

export const metadata = { title: "My profile" };

export default async function ProfilePage() {
  const s = await auth.requireSession();
  const [p, skills, projects] = await Promise.all([getProfile(s.workspaceId), listSkills(s.workspaceId), listProjects(s.workspaceId)]);
  const noEvidence = skills.filter((k) => !k.evidence.trim()).length;
  return (
    <>
      <PageHead title="My profile" sub="Only facts you can show. Jobs are compared with these skills and projects, never with anything made up." />
      <div className="stack" style={{ gap: 22 }}>
        <ProfileForm p={p} />
        <DailyLimitForm limit={await dailyLimit(s.workspaceId)} today={await appliedToday(s.workspaceId)} />

        <section className="stack" aria-label="Skills">
          <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
            <h2 style={{ fontSize: 18 }}>Skills <span className="faint">{skills.length}</span></h2>
            {noEvidence > 0 && <span className="badge badge-warn">{noEvidence} without evidence</span>}
          </div>
          <div className="card" style={{ overflow: "hidden" }}>
            {skills.map((k) => (
              <form key={`${k.id}:${k.level}:${k.evidence}`} action={updateSkillAction} className="skill-row">
                <input type="hidden" name="id" value={k.id} />
                <strong>{k.name}</strong>
                <select className="select" name="level" defaultValue={k.level} aria-label={`${k.name} level`}>
                  <option value="strong">Strong</option><option value="working">Working</option><option value="learning">Learning</option>
                </select>
                <input className="input" name="evidence" defaultValue={k.evidence} maxLength={500} placeholder="Where you used it (project, job, course)" aria-label={`${k.name} evidence`} />
                <span className="row" style={{ gap: 4 }}>
                  <button className="btn btn-sm" aria-label={`Save ${k.name}`}>Save</button>
                  <button formAction={deleteSkillAction} className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${k.name}`}><Icon name="x" size={13} /></button>
                </span>
              </form>
            ))}
            <AddSkillForm />
          </div>
        </section>

        <section className="stack" aria-label="Projects">
          <h2 style={{ fontSize: 18 }}>Projects <span className="faint">{projects.length}</span></h2>
          <p className="faint" style={{ fontSize: 13, marginTop: -6 }}>Live demos and code people can check. These are the proof behind your skills.</p>
          <div className="project-grid">
            {projects.map((pr) => (
              <article key={pr.id} className="card card-pad stack project-card" aria-label={`Project ${pr.name}`}>
                <div className="row between" style={{ gap: 8 }}>
                  <strong>{pr.name}</strong>
                  {pr.live_url && <a href={pr.live_url} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm"><Icon name="external" size={13} /> Live</a>}
                </div>
                <p className="muted" style={{ fontSize: 13.5, margin: 0 }}>{pr.description}</p>
                <div className="chips">{pr.tech.map((t) => <span key={t} className="chip">{t}</span>)}</div>
                <details>
                  <summary className="faint" style={{ fontSize: 13, cursor: "pointer" }}>Edit</summary>
                  <div style={{ marginTop: 10 }}><ProjectForm p={pr} /></div>
                </details>
              </article>
            ))}
          </div>
          <details className="card card-pad">
            <summary className="btn btn-sm" style={{ display: "inline-flex" }}><Icon name="plus" size={14} /> Add a project</summary>
            <div style={{ marginTop: 14 }}><ProjectForm /></div>
          </details>
        </section>
      </div>
    </>
  );
}
