import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { CustomerNotes } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { getCustomer, getSettings } from "@/lib/booking.ts";
import { formatTime, wallDate } from "@/lib/tz.ts";

export const metadata = { title: "Customer" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await auth.requireSession();
  const found = await getCustomer(s.workspaceId, (await params).id);
  if (!found) notFound();
  const { customer: c, history } = found;
  const { timezone: tz } = await getSettings(s.workspaceId);
  const dayFmt = new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const count = (st: string) => history.filter((b) => b.status === st).length;
  const upcoming = history.filter((b) => b.status === "confirmed" && new Date(b.starts_at).getTime() > Date.now()).length;
  return (
    <>
      <div className="row" style={{ gap: 12, marginBottom: 18 }}>
        <Link href="/app/customers" className="btn btn-ghost btn-icon" aria-label="All customers"><Icon name="arrowLeft" /></Link>
        <div>
          <h1 className="page-title" style={{ fontSize: 24 }}>{c.name}</h1>
          <a href={`mailto:${c.email}`} className="faint">{c.email}</a>
        </div>
      </div>
      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        {([["Bookings", history.length], ["Upcoming", upcoming], ["No-shows", count("no_show")], ["Cancelled", count("cancelled")]] as const).map(([l, v]) => (
          <div key={l} className="card stat"><div className="stat-label">{l}</div><div className="stat-value">{v}</div></div>
        ))}
      </div>
      <div className="grid split">
        <section className="card" aria-label="Booking history">
          {history.map((b) => {
            const day = wallDate(new Date(b.starts_at), tz);
            return (
              <Link key={b.id} href={`/app?week=${day}&b=${b.id}`} className="list-row">
                <span className="list-time">{formatTime(new Date(b.starts_at), tz)}</span>
                <span className="svc-bar" style={{ "--sc": b.color ?? "#64748b" } as React.CSSProperties} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <strong>{b.service_name}</strong>
                  <span className="faint" style={{ display: "block" }}>{dayFmt.format(new Date(`${day}T12:00:00Z`))}{b.staff_name ? ` · with ${b.staff_name}` : ""}</span>
                </span>
                {b.status === "no_show" ? <span className="badge badge-bad">No-show</span> : b.status === "cancelled" ? <span className="badge">Cancelled</span>
                  : new Date(b.starts_at).getTime() > Date.now() ? <span className="badge badge-ok">Upcoming</span> : <span className="badge">Done</span>}
              </Link>
            );
          })}
        </section>
        <section className="card card-pad"><CustomerNotes id={c.id} notes={c.notes} /></section>
      </div>
    </>
  );
}
