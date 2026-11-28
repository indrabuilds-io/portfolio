import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import Link from "next/link";
import { NewBugForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { listProjects, members } from "@/lib/bugs.ts";
import { listReleases } from "@/lib/releases.ts";
import { listTemplates } from "@/lib/g13.ts";

export const metadata = { title: "Report a bug" };

export default async function NewBug({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const s = await auth.requireSession();
  const [projects, team, releases, templates] = await Promise.all([listProjects(s.workspaceId), members(s.workspaceId), listReleases(s.workspaceId), listTemplates(s.workspaceId)]);
  const want = (await searchParams).project;
  return (
    <>
      <PageHead title="Report a bug" sub="Good reports get fixed faster: add steps and a screenshot." />
      <div className="card card-pad" style={{ maxWidth: 820 }}>
        {projects.length === 0 ? (
          <Empty icon="folder" title="Create a project first" sub="Bugs belong to a project, like “Web app” or “Mobile app”.">
            <Link href="/app/projects" className="btn btn-primary">Go to projects</Link>
          </Empty>
        ) : (
          <NewBugForm projects={projects} team={team} releases={releases} templates={templates} projectId={projects.find((p) => p.id === want)?.id ?? projects[0]!.id} />
        )}
      </div>
    </>
  );
}
