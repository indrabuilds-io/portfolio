import { myRatings } from "@p10/core/ai-feedback.ts";
import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { ManualBooking, MoveBooking } from "@/components/forms.tsx";
import { DaySummary } from "@/components/DaySummary.tsx";
import { insightsFor } from "@/lib/insights-data.ts";
import { auth } from "@/lib/auth.ts";
import { bookingById, bookingsBetween, customerIdByEmail, daysOff, getHours, getSettings, listServices, listStaff, stats } from "@/lib/booking.ts";
import { addDays, formatTime, hhmm, wallDate, wallParts, weekday, zoneLabel, zonedToUtc } from "@/lib/tz.ts";
import { cancelBookingAction, noShowAction } from "../actions.ts";
import { OnboardingSlot } from "@/components/onboarding-slot.tsx";
import { resourceLoad, staffLoad } from "@/lib/overview.ts";

export const metadata = { title: "Calendar" };

const money = (c: number) => new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(c / 100);
const PX_PER_MIN = 1.1;

export default async function Calendar({ searchParams }: { searchParams: Promise<{ week?: string; b?: string; add?: string; staff?: string }> }) {
  const s = await auth.requireSession();
  const settings = await getSettings(s.workspaceId);
  const tz = settings.timezone;
  const sp = await searchParams;
  const today = wallDate(new Date(), tz);
  const base = /^\d{4}-\d{2}-\d{2}$/.test(sp.week ?? "") ? sp.week! : today;
  const monday = addDays(base, -((weekday(base) + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const staffAll = await listStaff(s.workspaceId);
  const staffId = staffAll.some((p) => p.id === sp.staff) ? sp.staff : undefined;
  const [bookingsAll, hours, off, services, k] = await Promise.all([
    bookingsBetween(s.workspaceId, zonedToUtc(monday, 0, tz), zonedToUtc(addDays(monday, 7), 0, tz), true, staffId),
    getHours(s.workspaceId, staffId),
    daysOff(s.workspaceId),
    listServices(s.workspaceId, true),
    stats(s.workspaceId, tz),
  ]);
  const offSet = new Map(off.map((d) => [d.day, d.note]));
  const ins = await insightsFor(s.workspaceId);
  // U5 resources: how full each person's shown week is (only on the all-staff calendar).
  const load = staffId ? [] : await staffLoad(s.workspaceId, zonedToUtc(monday, 0, tz), zonedToUtc(addDays(monday, 7), 0, tz), days, new Set(offSet.keys()));
  const rooms = staffId ? [] : await resourceLoad(s.workspaceId, zonedToUtc(monday, 0, tz), zonedToUtc(addDays(monday, 7), 0, tz));
  const hrs = (m: number) => `${Math.round((m / 60) * 10) / 10}h`;
  const bookings = bookingsAll.filter((b) => b.status !== "cancelled");
  const staffColor = new Map(staffAll.map((p) => [p.id, p.color]));
  const q = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ week: monday, ...(staffId && { staff: staffId }), ...extra });
    return `/app?${p}`;
  };
  // The grid also stretches to fit bookings added outside opening hours (e.g. an early 7:00 appointment).
  const bookingMins = bookingsAll.filter((b) => b.status !== "cancelled").flatMap((b) => {
    const a = wallParts(new Date(b.starts_at), tz), z = wallParts(new Date(b.ends_at), tz);
    return [a.h * 60 + a.min, z.h * 60 + z.min];
  });
  const startMin = Math.floor(Math.min(8 * 60, ...hours.map((h) => h.start_min), ...bookingMins) / 60) * 60;
  const endMin = Math.ceil(Math.max(18 * 60, ...hours.map((h) => h.end_min), ...bookingMins) / 60) * 60;
  const hourMarks = Array.from({ length: Math.ceil((endMin - startMin) / 60) + 1 }, (_, i) => startMin + i * 60).filter((m) => m <= endMin);
  // a booking just moved to another week keeps its details (and the "Moved" note) open
  const found = sp.b ? bookingsAll.find((b) => b.id === sp.b) ?? await bookingById(s.workspaceId, sp.b) : undefined;
  const selected = found && found.status !== "cancelled" ? found : undefined;
  const selectedCustomer = selected ? await customerIdByEmail(s.workspaceId, selected.customer_email) : null;
  const selectedPast = selected ? new Date(selected.starts_at).getTime() < Date.now() : false;
  const selectedLocal = selected ? (() => { const p = wallParts(new Date(selected.starts_at), tz); return `${wallDate(new Date(selected.starts_at), tz)}T${String(p.h).padStart(2, "0")}:${String(p.min).padStart(2, "0")}`; })() : "";
  const nowParts = wallParts(new Date(), tz);
  const nowMin = nowParts.h * 60 + nowParts.min;
  const fmtRange = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <>
      <OnboardingSlot />
      <PageHead title="Calendar" sub={`${settings.business_name} · times in ${tz.replace(/_/g, " ")} (${zoneLabel(tz)})`}>
        <Link href={q({ add: "1" })} scroll={false} className="btn btn-primary"><Icon name="plus" /> Add booking</Link>
      </PageHead>

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        {[
          ["Today", String(k.today)],
          ["Next 7 days", String(k.week)],
          ["Booked value (7 days)", money(k.revenue)],
          ["Cancelled / no-show (30 days)", `${k.cancelled} / ${k.no_shows}`],
        ].map(([l, v]) => (
          <div key={l} className="card stat"><div className="stat-label">{l}</div><div className="stat-value">{v}</div></div>
        ))}
      </div>

      {load.length > 0 && (
        <section className="card bf-load" aria-labelledby="bf-load-h">
          <h2 id="bf-load-h" className="bf-h">Who&apos;s busy this week</h2>
          <ul>
            {load.map((p) => (
              <li key={p.id}>
                <span className="bf-dot" style={{ background: p.color }} aria-hidden="true" />
                <span className="bf-name">{p.name}</span>
                <span className="bf-bar" role="img" aria-label={`${p.name}: ${p.pct}% booked`}><span style={{ width: `${p.pct}%`, background: p.color }} /></span>
                <span className="bf-num"><strong>{p.pct}%</strong> <span className="faint">{hrs(p.bookedMin)} of {hrs(p.openMin)}</span></span>
              </li>
            ))}
          </ul>
          {rooms.length > 0 && (<>
            <h3 className="bf-h bf-sub">Rooms &amp; equipment</h3>
            <ul>
              {rooms.map((r) => (
                <li key={r.id}>
                  <span className="bf-dot bf-room" aria-hidden="true" />
                  <span className="bf-name">{r.name}</span>
                  <span aria-hidden="true" />
                  <span className="bf-num"><strong>{hrs(r.mins)}</strong> <span className="faint">{r.n} booking{r.n === 1 ? "" : "s"}</span></span>
                </li>
              ))}
            </ul>
          </>)}
        </section>
      )}

      <DaySummary builtIn={ins.summary} canUseAi={ins.canUseAi} suggestions={ins.suggestions} day={today} rating={(await myRatings(s, "day_summary", [`d-${today}`]))[`day_summary:d-${today}`] ?? 0} />

      <div className="card cal-wrap">
        <div className="row between cal-bar">
          <div className="row" style={{ gap: 6 }}>
            <Link href={`/app?week=${addDays(monday, -7)}`} className="btn btn-sm btn-icon" aria-label="Previous week"><Icon name="arrowLeft" size={15} /></Link>
            <Link href="/app" className="btn btn-sm">Today</Link>
            <Link href={`/app?week=${addDays(monday, 7)}`} className="btn btn-sm btn-icon" aria-label="Next week"><Icon name="arrowRight" size={15} /></Link>
          </div>
          <strong>{fmtRange.format(new Date(`${monday}T12:00:00Z`))} – {fmtRange.format(new Date(`${addDays(monday, 6)}T12:00:00Z`))}</strong>
        </div>
        {staffAll.length > 1 && (
          <nav className="tabs staff-tabs" aria-label="Calendar for">
            <Link href={`/app?week=${monday}`} aria-current={!staffId ? "true" : undefined}>Everyone</Link>
            {staffAll.map((p) => (
              <Link key={p.id} href={`/app?week=${monday}&staff=${p.id}`} aria-current={staffId === p.id ? "true" : undefined}>
                <span className="staff-dot" style={{ background: p.color }} /> {p.name}
              </Link>
            ))}
          </nav>
        )}
        <div className="cal" style={{ "--h": `${(endMin - startMin) * PX_PER_MIN}px` } as React.CSSProperties}>
          <div className="cal-times">
            <div className="cal-head" />
            <div className="cal-col-body">
              {hourMarks.map((m) => (
                <span key={m} className="cal-time" style={{ top: (m - startMin) * PX_PER_MIN }}>{hhmm(m)}</span>
              ))}
            </div>
          </div>
          {days.map((d) => {
            const wd = weekday(d);
            const open = hours.filter((h) => h.weekday === wd);
            const dayBookings = bookings.filter((b) => wallDate(new Date(b.starts_at), tz) === d);
            const isToday = d === today;
            return (
              <div key={d} className={`cal-col ${isToday ? "today" : ""}`} aria-label={d}>
                <div className="cal-head">
                  <span className="faint">{new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`))}</span>
                  <strong>{Number(d.slice(8))}</strong>
                </div>
                <div className="cal-col-body">
                  {hourMarks.map((m) => <span key={m} className="cal-line" style={{ top: (m - startMin) * PX_PER_MIN }} />)}
                  {!offSet.has(d) && open.map((h, i) => (
                    <span key={i} className="cal-open" style={{ top: (h.start_min - startMin) * PX_PER_MIN, height: (h.end_min - h.start_min) * PX_PER_MIN }} />
                  ))}
                  {offSet.has(d) && <span className="cal-off">Day off{offSet.get(d) ? ` · ${offSet.get(d)}` : ""}</span>}
                  {isToday && nowMin >= startMin && nowMin <= endMin && <span className="cal-now" style={{ top: (nowMin - startMin) * PX_PER_MIN }} />}
                  {dayBookings.map((b) => {
                    const p = wallParts(new Date(b.starts_at), tz);
                    const top = (p.h * 60 + p.min - startMin) * PX_PER_MIN;
                    const height = Math.max(22, ((new Date(b.ends_at).getTime() - new Date(b.starts_at).getTime()) / 60000) * PX_PER_MIN - 2);
                    return (
                      <Link key={b.id} href={q({ b: b.id })} scroll={false} className={`cal-event ${b.status === "no_show" ? "is-noshow" : ""}`}
                        style={{ top, height, "--ec": b.color ?? "#64748b" } as React.CSSProperties}>
                        {b.status === "no_show" && <span className="sr-only">No show: </span>}
                        {!staffId && b.staff_id && <span className="ev-staff" style={{ background: staffColor.get(b.staff_id) }} title={b.staff_name ?? ""} aria-hidden="true" />}
                        {height < 40 ? (
                          <span className="one-line"><strong>{b.customer_name}</strong> {formatTime(new Date(b.starts_at), tz)}<span className="sr-only">, {b.service_name}{b.staff_name ? `, with ${b.staff_name}` : ""}</span></span>
                        ) : (
                          <>
                            <strong>{b.customer_name}</strong>
                            <span>{formatTime(new Date(b.starts_at), tz)} · {b.service_name}{!staffId && b.staff_name ? ` · ${b.staff_name.split(" ")[0]}` : ""}</span>
                          </>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {(selected || sp.add) && (
        <>
          <Link href={q({})} scroll={false} className="scrim" aria-hidden="true" tabIndex={-1} />
          <aside className="drawer card" role="dialog" aria-label={selected ? "Booking details" : "Add booking"}>
            <div className="row between">
              <h2 style={{ fontSize: 18 }}>{selected ? "Booking" : "Add a booking"}</h2>
              <Link href={q({})} scroll={false} className="btn btn-ghost btn-icon" aria-label="Close"><Icon name="x" /></Link>
            </div>
            {selected ? (
              <div className="stack">
                <div className="summary"><span className="svc-bar" style={{ "--sc": selected.color ?? "#64748b" } as React.CSSProperties} />
                  <div>
                    <strong>{selected.service_name}</strong>
                    <div className="muted">
                      {new Intl.DateTimeFormat("en", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(new Date(selected.starts_at))},{" "}
                      {formatTime(new Date(selected.starts_at), tz)} – {formatTime(new Date(selected.ends_at), tz)}
                    </div>
                  </div>
                </div>
                <dl className="meta-list">
                  <dt>Customer</dt><dd>{selectedCustomer ? <Link href={`/app/customers/${selectedCustomer}`} className="link-accent">{selected.customer_name}</Link> : selected.customer_name}</dd>
                  {selected.staff_name && (<><dt>With</dt><dd>{selected.staff_name}</dd></>)}
                  {selected.status === "no_show" && (<><dt>Status</dt><dd><span className="badge badge-bad">No-show</span></dd></>)}
                  <dt>Email</dt><dd><a href={`mailto:${selected.customer_email}`}>{selected.customer_email}</a></dd>
                  <dt>Booked</dt><dd>{selected.source === "online" ? "Online" : "By you"}</dd>
                  {selected.notes && (<><dt>Notes</dt><dd>{selected.notes}</dd></>)}
                  {(selected.answers ?? []).map((x) => (<span key={x.q} style={{ display: "contents" }}><dt>{x.label}</dt><dd>{x.a}</dd></span>))}
                </dl>
                {selectedPast ? (
                  <form action={noShowAction}>
                    <input type="hidden" name="id" value={selected.id} />
                    <input type="hidden" name="value" value={selected.status === "no_show" ? "no" : "yes"} />
                    <SubmitButton className="btn" pending="Saving…">{selected.status === "no_show" ? "They came after all" : "Mark as no-show"}</SubmitButton>
                  </form>
                ) : (
                  <>
                    <h3 style={{ fontSize: 14 }}>Move to another time</h3>
                    <MoveBooking id={selected.id} staff={staffAll.filter((p) => p.active)} staffId={selected.staff_id} when={selectedLocal} />
                    <form action={cancelBookingAction}>
                      <input type="hidden" name="id" value={selected.id} />
                      <SubmitButton className="btn btn-danger" pending="Cancelling…"><Icon name="x" size={15} /> Cancel booking</SubmitButton>
                    </form>
                  </>
                )}
              </div>
            ) : (
              <ManualBooking services={services} tz={tz} defaultDate={days.includes(today) ? today : monday} staff={staffAll.filter((p) => p.active)} />
            )}
          </aside>
        </>
      )}
    </>
  );
}
