import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { getSettings } from "@/lib/booking.ts";
import { listOutbox, listWaitlist } from "@/lib/outbox.ts";

export const metadata = { title: "Messages" };

const KIND = { confirmation: "Confirmation", reminder: "Reminder", moved: "New time", cancelled: "Cancelled", waitlist: "Waitlist: a time opened" } as const;

export default async function Messages({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const s = await auth.requireSession();
  const show = (await searchParams).show === "all" ? "all" : "queued";
  const [rows, waitlist, { timezone: tz }] = await Promise.all([listOutbox(s.workspaceId, show), listWaitlist(s.workspaceId), getSettings(s.workspaceId)]);
  const fmt = new Intl.DateTimeFormat("en", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const dayFmt = new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const now = Date.now();
  return (
    <>
      <PageHead title="Messages" sub="What your customers are told about their bookings.">
        <nav className="tabs" aria-label="Show messages">
          <Link href="/app/messages" aria-current={show === "queued" ? "true" : undefined}>Waiting</Link>
          <Link href="/app/messages?show=all" aria-current={show === "all" ? "true" : undefined}>All</Link>
        </nav>
      </PageHead>
      <p className="badge badge-warn" style={{ marginBottom: 14, whiteSpace: "normal", height: "auto", lineHeight: 1.4, padding: "6px 10px" }}><Icon name="mail" size={12} /> Email is not connected yet, so these messages are kept here and not sent. They go out once email is set up.</p>
      <div className="grid split">
        <section className="card" aria-label="Outbox" style={{ overflow: "hidden" }}>
          {rows.length === 0 ? <Empty icon="mail" title="No messages" /> : rows.map((m) => (
            <details key={m.id} className="msg-row">
              <summary>
                <span className={`badge ${m.kind === "cancelled" ? "badge-bad" : m.kind === "waitlist" ? "badge-info" : ""}`}>{KIND[m.kind]}</span>
                <span style={{ flex: 1, minWidth: 0 }}><strong className="ellipsis">{m.subject}</strong><span className="faint" style={{ display: "block", fontSize: 13 }}>To {m.to_email}</span></span>
                <span className="faint" style={{ fontSize: 12.5, whiteSpace: "nowrap" }}>
                  {m.cancelled_at ? "Not needed any more" : new Date(m.send_after).getTime() > now ? `Due ${fmt.format(new Date(m.send_after))}` : "Due now"}
                </span>
              </summary>
              <pre className="msg-body">{m.body}</pre>
            </details>
          ))}
        </section>
        <section className="card card-pad stack" aria-label="Waitlist">
          <h2 style={{ fontSize: 16 }}>Waitlist</h2>
          {waitlist.length === 0 ? <p className="faint" style={{ margin: 0 }}>Nobody is waiting.</p> : waitlist.map((w) => (
            <div key={w.id} className="row between" style={{ gap: 8 }}>
              <span><strong>{w.name}</strong> <span className="faint">· {w.service_name} · {dayFmt.format(new Date(`${w.day}T12:00:00Z`))}</span></span>
              {w.notified_at ? <span className="badge badge-ok">Told a time opened</span> : <span className="badge">Waiting</span>}
            </div>
          ))}
          <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>When a booking on a full day is cancelled, everyone waiting for that service and day gets one message.</p>
        </section>
      </div>
    </>
  );
}
