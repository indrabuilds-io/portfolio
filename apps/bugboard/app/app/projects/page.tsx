import Link from "next/link";
import { headers } from "next/headers";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { CopyLink, NewProjectForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { listProjects } from "@/lib/bugs.ts";
import { listTemplates } from "@/lib/g13.ts";
import { DeleteTemplate, TemplateForm } from "@/components/g13.tsx";
import { regenerateLinkAction } from "../../actions.ts";

export const metadata = { title: "Projects" };

export default async function Projects() {
  const s = await auth.requireSession();
  const [projects, templates] = await Promise.all([listProjects(s.workspaceId), listTemplates(s.workspaceId)]);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  return (
    <>
      <PageHead title="Projects" sub="Each project has its own bug numbers and a public report link for customers." />
      <div className="split grid">
        <div className="stack" style={{ gap: 14 }}>
          {projects.map((p) => (
            <article key={p.id} className="card card-pad stack" aria-label={p.name}>
              <div className="row between" style={{ flexWrap: "wrap" }}>
                <div className="row" style={{ gap: 12 }}>
                  <span className="p-logo" style={{ background: p.color }}>{p.key}</span>
                  <div>
                    <h2 style={{ fontSize: 17 }}>{p.name}</h2>
                    <p className="faint">{p.total} bugs · {p.open} open{p.critical > 0 ? ` · ${p.critical} critical` : ""} · {p.from_form} from the public form</p>
                  </div>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <Link className="btn btn-sm" href={`/app?project=${p.id}&view=all`}>View bugs</Link>
                  <Link className="btn btn-sm btn-primary" href={`/app/new?project=${p.id}`}><Icon name="plus" size={14} /> Report</Link>
                </div>
              </div>
              <div className="field">
                <span className="label">Public report link: anyone with it can report a bug</span>
                <CopyLink url={`${origin}/report/${p.report_token}`} label={`Report link for ${p.name}`} />
              </div>
              <form action={regenerateLinkAction}>
                <input type="hidden" name="projectId" value={p.id} />
                <button className="btn btn-ghost btn-sm" aria-label={`Make a new link (old one stops working): ${p.name}`}>
                  <Icon name="shield" size={14} /> Make a new link (old one stops working)
                </button>
              </form>
            </article>
          ))}
        </div>
        <div className="card card-pad stack">
          <h2 style={{ fontSize: 17 }}>New project</h2>
          <NewProjectForm />
        </div>
      </div>
      <section className="grid split" style={{ marginTop: 18 }} aria-label="Reproduction templates">
        <div className="card card-pad stack">
          <h2 style={{ fontSize: 17 }}>Reproduction templates</h2>
          <p className="faint" style={{ margin: 0 }}>Ready-made steps for problems that come up often. They are offered on the new-bug form and the public report form.</p>
          {templates.length === 0 && <p className="faint">None yet.</p>}
          {templates.map((t) => (
            <div key={t.id} className="row between" style={{ gap: 8 }}>
              <span><strong>{t.name}</strong> <span className="faint">· {t.project_key ?? "every project"} · {t.steps.split("\n").length} steps</span></span>
              <DeleteTemplate id={t.id} name={t.name} />
            </div>
          ))}
        </div>
        <div className="card card-pad stack">
          <h2 style={{ fontSize: 17 }}>New template</h2>
          <TemplateForm projects={projects} />
        </div>
      </section>
    </>
  );
}
