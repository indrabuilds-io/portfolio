import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { DueChip, PriorityDot, daysUntil } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { myTasks } from "@/lib/board.ts";

export const metadata = { title: "My tasks" };

export default async function MyTasks() {
  const s = await auth.requireSession();
  const tasks = await myTasks(s.workspaceId, s.userId);
  const groups: [string, typeof tasks][] = [
    ["Late", tasks.filter((t) => t.due_date && daysUntil(t.due_date) < 0)],
    ["Today", tasks.filter((t) => t.due_date && daysUntil(t.due_date) === 0)],
    ["This week", tasks.filter((t) => t.due_date && daysUntil(t.due_date) > 0 && daysUntil(t.due_date) <= 7)],
    ["Later", tasks.filter((t) => t.due_date && daysUntil(t.due_date) > 7)],
    ["No date", tasks.filter((t) => !t.due_date)],
  ];
  return (
    <>
      <PageHead title="My tasks" sub={`${tasks.length} open tasks assigned to you`} />
      {tasks.length === 0 ? (
        <div className="card"><Empty icon="check" title="Nothing assigned to you" sub="Enjoy the calm." /></div>
      ) : (
        <div className="stack" style={{ gap: 18 }}>
          {groups.filter(([, list]) => list.length).map(([name, list]) => (
            <section key={name} className="stack" style={{ gap: 8 }}>
              <h2 className={`group-title ${name === "Late" ? "late" : ""}`}>{name} <span className="faint">{list.length}</span></h2>
              <div className="card" style={{ overflow: "hidden" }}>
                {list.map((t) => (
                  <Link key={t.id} href={`/app/p/${t.project_id}?task=${t.id}`} className="my-row">
                    <PriorityDot priority={t.priority} />
                    <span className="task-title" style={{ flex: 1 }}>{t.title}</span>
                    <span className="badge hide-sm"><span className="dot" style={{ color: t.project_color }} /> {t.project_name}</span>
                    <span className="badge hide-sm">{t.column_name}</span>
                    <DueChip due={t.due_date} />
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
