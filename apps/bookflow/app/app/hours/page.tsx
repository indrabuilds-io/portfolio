import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { AddStaffForm, DayOffForm, HoursEditor, SettingsForm, ToggleStaff } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { daysOff, getHours, getSettings, listStaff } from "@/lib/booking.ts";
import { removeDayOffAction } from "../../actions.ts";

export const metadata = { title: "Hours & rules" };

export default async function Hours({ searchParams }: { searchParams: Promise<{ staff?: string }> }) {
  const s = await auth.requireSession();
  const [settings, staff, off] = await Promise.all([getSettings(s.workspaceId), listStaff(s.workspaceId), daysOff(s.workspaceId)]);
  const wanted = (await searchParams).staff;
  const person = staff.find((p) => p.id === wanted) ?? staff[0]!;
  const hours = await getHours(s.workspaceId, person.id);
  const zones = Intl.supportedValuesOf("timeZone");
  const dayFmt = new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <>
      <PageHead title="Hours & rules" sub="When each person can be booked." />
      <div className="grid split">
        <section className="card card-pad stack" aria-label="Weekly hours">
          <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
            <h2 style={{ fontSize: 16 }}>Weekly hours</h2>
            <nav className="tabs" aria-label="Staff">
              {staff.map((p) => (
                <Link key={p.id} href={`/app/hours?staff=${p.id}`} aria-current={p.id === person.id ? "true" : undefined}>
                  <span className="staff-dot" style={{ background: p.color }} /> {p.name}{!p.active && " (paused)"}
                </Link>
              ))}
            </nav>
          </div>
          <p className="faint">{person.name}&apos;s hours. Add two ranges on a day for a lunch break.</p>
          <HoursEditor key={person.id} initial={hours} staffId={person.id} />
          <div className="row between" style={{ gap: 8, flexWrap: "wrap", borderTop: "1px solid var(--line)", paddingTop: 12 }}>
            <span className="faint" style={{ fontSize: 13 }}>{person.active ? `${person.name} is taking bookings.` : `${person.name} is paused: existing bookings stay.`}</span>
            <ToggleStaff id={person.id} active={person.active} name={person.name} />
          </div>
        </section>
        <div className="stack">
          <section className="card card-pad stack" aria-label="Staff">
            <h2 style={{ fontSize: 16 }}>Team</h2>
            <p className="faint" style={{ margin: 0, fontSize: 13 }}>Each person has their own calendar. Customers can pick someone or take the first free person.</p>
            <AddStaffForm />
          </section>
          <section className="card card-pad stack">
            <h2 style={{ fontSize: 16 }}>Booking rules</h2>
            <SettingsForm settings={settings} zones={zones} />
          </section>
          <section className="card card-pad stack">
            <h2 style={{ fontSize: 16 }}>Days off (whole business)</h2>
            {off.length === 0 && <p className="faint">No days off planned.</p>}
            {off.map((d) => (
              <div key={d.day} className="row between">
                <span><strong>{dayFmt.format(new Date(`${d.day}T12:00:00Z`))}</strong> {d.note && <span className="faint">· {d.note}</span>}</span>
                <form action={removeDayOffAction}>
                  <input type="hidden" name="day" value={d.day} />
                  <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove day off ${d.day}`}><Icon name="x" size={14} /></button>
                </form>
              </div>
            ))}
            <DayOffForm />
          </section>
        </div>
      </div>
    </>
  );
}
