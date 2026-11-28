import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { listCustomers } from "@/lib/booking.ts";
import { headers } from "next/headers";
import { rebookList } from "@/lib/g9.ts";
import { getSettings } from "@/lib/booking.ts";
import { CopyNote } from "@/components/g9-forms.tsx";

export const metadata = { title: "Customers" };

const ago = (d: Date) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(d));

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await auth.requireSession();
  const q = ((await searchParams).q ?? "").trim();
  const [rows, due, settings] = await Promise.all([listCustomers(s.workspaceId, q), q ? Promise.resolve([]) : rebookList(s.workspaceId), getSettings(s.workspaceId)]);
  const when = (d: Date) => new Intl.DateTimeFormat("en", { timeZone: settings.timezone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
  const h = await headers();
  const link = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/book/${s.workspaceId}`;
  return (
    <>
      <PageHead title="Customers" sub="Everyone who has booked, with their history.">
        <form action="/app/customers" className="search-box" role="search">
          <Icon name="search" />
          <input className="input" type="search" name="q" defaultValue={q} placeholder="Name or email" aria-label="Search customers" />
        </form>
      </PageHead>
      {due.length > 0 && (
        <section className="card card-pad stack" aria-label="Due to rebook" style={{ gap: 10, marginBottom: 16 }}>
          <div>
            <h2 style={{ fontSize: 16, margin: 0 }}>Due to rebook</h2>
            <p className="faint" style={{ margin: 0, fontSize: 13 }}>Regulars whose usual gap has passed and who have nothing booked. Copy a note and send it yourself.</p>
          </div>
          <ul className="rebook">
            {due.map((d) => (
              <li key={`${d.email}${d.service_id}`}>
                <span style={{ minWidth: 0 }}>
                  <strong>{d.name}</strong> · {d.service_name}
                  <span className="faint" style={{ display: "block", fontSize: 13 }}>
                    Usually every {d.everyDays % 7 === 0 ? `${d.everyDays / 7} week${d.everyDays === 7 ? "" : "s"}` : `${d.everyDays} days`} · last {ago(d.last)} · {d.dueDays === 0 ? "due today" : `${d.dueDays} day${d.dueDays === 1 ? "" : "s"} overdue`}
                    {d.suggested ? ` · free: ${when(new Date(d.suggested))}` : ""}
                  </span>
                </span>
                <CopyNote label={`Copy note for ${d.name}`} text={`Hi ${d.name.split(" ")[0]}, it has been a while since your last ${d.service_name.toLowerCase()}.${d.suggested ? ` ${when(new Date(d.suggested))} is free if that suits you.` : ""} Book any time here: ${link}\n\n${settings.business_name}`} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="card" style={{ overflow: "hidden" }}>
        {rows.length === 0 ? <Empty icon="users" title={q ? "No customers match" : "No customers yet"} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Customer</th><th>Bookings</th><th className="hide-sm">Upcoming</th><th className="hide-sm">No-shows</th><th className="hide-sm">Last</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/app/customers/${c.id}`} className="link-accent">{c.name}</Link><span className="faint" style={{ display: "block", fontSize: 13 }}>{c.email}</span></td>
                    <td>{c.bookings}</td>
                    <td className="hide-sm">{c.upcoming || "—"}</td>
                    <td className="hide-sm">{c.no_shows ? <span className="badge badge-bad">{c.no_shows}</span> : "—"}</td>
                    <td className="hide-sm faint">{c.last_at ? ago(c.last_at) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
