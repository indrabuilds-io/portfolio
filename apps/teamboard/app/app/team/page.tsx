import { PageHead } from "@p10/core/ui/shell.tsx";
import { Initials } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { members } from "@/lib/board.ts";

export const metadata = { title: "Team" };

export default async function Team() {
  const s = await auth.requireSession();
  const team = await members(s.workspaceId);
  const max = Math.max(1, ...team.map((m) => m.open_tasks));
  return (
    <>
      <PageHead title="Team" sub="Workload across all projects" />
      <div className="grid cols-2">
        {team.map((m) => (
          <div key={m.id} className="card card-pad stack" style={{ gap: 12 }}>
            <div className="row">
              <Initials name={m.name} />
              <div>
                <strong>{m.name}{m.id === s.userId && " (you)"}</strong>
                <div className="faint" style={{ textTransform: "capitalize" }}>{m.role}</div>
              </div>
            </div>
            <div>
              <div className="row between faint" style={{ marginBottom: 6 }}><span>Open tasks</span><strong>{m.open_tasks}</strong></div>
              <div className="progress"><span style={{ width: `${(m.open_tasks / max) * 100}%` }} /></div>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <span className={`badge ${m.overdue ? "badge-bad" : "badge-ok"}`}>{m.overdue} late</span>
              <span className="badge">{m.done_week} done this week</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
