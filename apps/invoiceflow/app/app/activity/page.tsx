import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { auth } from "@/lib/auth.ts";
import { listActivity } from "@/lib/tracker-data.ts";

export const metadata = { title: "Activity" };

const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(d));
const time = (d: Date) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(d));

export default async function Activity() {
  const s = await auth.requireSession();
  const rows = await listActivity(s.workspaceId);
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = day(r.created_at);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  return (
    <>
      <PageHead title="Activity" sub="Who did what, and when. Times are UTC." />
      {rows.length === 0 ? <div className="card"><Empty icon="clock" title="No activity yet" sub="Sending, payments and reminders are recorded here." /></div> : (
        <div className="stack">
          {[...groups].map(([d, list]) => (
            <section key={d} className="card card-pad" aria-label={d}>
              <h2 className="group-title">{d}</h2>
              <ul className="activity">
                {list.map((a) => (
                  <li key={a.id} className={`act-${a.kind}`}>
                    <span className="faint mono">{time(a.created_at)}</span>
                    <span>{a.invoice_id ? <Link href={`/app/invoices/${a.invoice_id}`} className="strong-link">{a.text}</Link> : a.text}</span>
                    <span className="faint">{a.user_name}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
