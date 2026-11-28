import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { auth } from "@/lib/auth.ts";
import { bookingsBetween, getSettings } from "@/lib/booking.ts";
import { formatTime, wallDate } from "@/lib/tz.ts";

export const metadata = { title: "Bookings" };

export default async function List({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const s = await auth.requireSession();
  const { timezone: tz } = await getSettings(s.workspaceId);
  const wanted = (await searchParams).show;
  const show = wanted === "past" || wanted === "cancelled" || wanted === "noshow" ? wanted : "upcoming";
  const now = new Date();
  const all =
    show === "upcoming"
      ? await bookingsBetween(s.workspaceId, now, new Date(now.getTime() + 365 * 86400_000))
      : await bookingsBetween(s.workspaceId, new Date(now.getTime() - 365 * 86400_000), show === "past" ? now : new Date(now.getTime() + 365 * 86400_000), true);
  const list = show === "cancelled" ? all.filter((b) => b.status === "cancelled") : show === "noshow" ? all.filter((b) => b.status === "no_show").reverse()
    : show === "past" ? all.filter((b) => b.status !== "cancelled").reverse() : all;
  const groups = new Map<string, typeof list>();
  for (const b of list) {
    const d = wallDate(new Date(b.starts_at), tz);
    groups.set(d, [...(groups.get(d) ?? []), b]);
  }
  const dayFmt = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  return (
    <>
      <PageHead title="Bookings" sub={`Times in ${tz.replace(/_/g, " ")}`}>
        <nav className="tabs" aria-label="Show">
          {[["upcoming", "Upcoming"], ["past", "Past"], ["noshow", "No-shows"], ["cancelled", "Cancelled"]].map(([k, l]) => (
            <Link key={k} href={`/app/list?show=${k}`} aria-current={show === k}>{l}</Link>
          ))}
        </nav>
      </PageHead>
      {list.length === 0 ? (
        <div className="card"><Empty icon="clock" title="Nothing here" /></div>
      ) : (
        <div className="stack" style={{ gap: 18 }}>
          {[...groups].map(([day, items]) => (
            <section key={day} className="stack" style={{ gap: 8 }}>
              <h2 className="group-title">{dayFmt.format(new Date(`${day}T12:00:00Z`))}</h2>
              <div className="card">
                {items.map((b) => (
                  <Link key={b.id} href={`/app?week=${day}&b=${b.id}`} className="list-row">
                    <span className="list-time">{formatTime(new Date(b.starts_at), tz)}</span>
                    <span className="svc-bar" style={{ "--sc": b.color ?? "#64748b" } as React.CSSProperties} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <strong>{b.customer_name}</strong>
                      <span className="faint" style={{ display: "block" }}>{b.service_name}{b.staff_name ? ` · with ${b.staff_name}` : ""} · {b.customer_email}</span>
                    </span>
                    {b.status === "no_show" ? <span className="badge badge-bad">No-show</span> : b.status === "cancelled" ? <span className="badge badge-bad">Cancelled</span> : <span className="badge hide-sm">{b.source === "online" ? "Online" : "Added by you"}</span>}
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
