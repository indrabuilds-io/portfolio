import { PageHead } from "@p10/core/ui/shell.tsx";
import { initials } from "@/components/badges.tsx";
import { auth } from "@/lib/auth.ts";
import { members } from "@/lib/tickets.ts";

export const metadata = { title: "Team" };

export default async function Team() {
  const s = await auth.requireSession();
  const team = await members(s.workspaceId);
  const max = Math.max(1, ...team.map((m) => m.open_count));
  return (
    <>
      <PageHead title="Team" sub="Who is working on what" />
      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr><th>Agent</th><th>Role</th><th>Open tickets</th><th>Solved this week</th></tr>
          </thead>
          <tbody>
            {team.map((m) => (
              <tr key={m.id}>
                <td>
                  <div className="row">
                    <span className="avatar">{initials(m.name)}</span>
                    <strong>{m.name}{m.id === s.userId && " (you)"}</strong>
                  </div>
                </td>
                <td>
                  <span className={`badge ${m.role === "owner" ? "badge-accent" : ""}`} style={{ textTransform: "capitalize" }}>{m.role}</span>
                </td>
                <td style={{ minWidth: 180 }}>
                  <div className="row" style={{ gap: 10 }}>
                    <div className="progress" style={{ flex: 1 }}><span style={{ width: `${(m.open_count / max) * 100}%` }} /></div>
                    <strong style={{ fontVariantNumeric: "tabular-nums" }}>{m.open_count}</strong>
                  </div>
                </td>
                <td><strong>{m.solved_week}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
