import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import Link from "next/link";
import { ThemeToggle } from "@p10/core/ui/client.tsx";
import { CancelOwnBooking } from "@/components/CustomerChange.tsx";
import { canChangeOnline } from "@/lib/slots.ts";
import { LocalTime } from "@/components/LocalTime.tsx";
import { auth } from "@/lib/auth.ts";
import { bookingByToken } from "@/lib/booking.ts";

export const metadata = { title: "Your booking", robots: { index: false } };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ new?: string; moved?: string }> };

export default async function BookingPage({ params, searchParams }: Props) {
  await auth.ready();
  const { token } = await params;
  const b = await bookingByToken(token);
  if (!b) notFound();
  const sp = await searchParams;
  const isNew = sp.new === "1";
  const moved = sp.moved === "1";
  const cancelled = b.status === "cancelled";
  const past = new Date(b.starts_at).getTime() < Date.now();
  const canChange = !past && b.status === "confirmed" && canChangeOnline(new Date(b.starts_at), b.cancel_hours);
  return (
    <div className="public">
      <header className="l-nav">
        <strong>{b.business_name}</strong>
        <ThemeToggle />
      </header>
      <main id="main" tabIndex={-1} className="book-wrap">
        <div className={`card confirm ${cancelled ? "is-cancelled" : ""}`}>
          <span className={`confirm-icon ${cancelled ? "bad" : ""}`}><Icon name={cancelled ? "x" : "check"} size={30} /></span>
          <h1 style={{ fontSize: 28 }}>{cancelled ? "Booking cancelled" : moved ? "Your booking was moved" : isNew ? "You're booked!" : "Your booking"}</h1>
          <div className="confirm-card">
            <span className="svc-bar" style={{ "--sc": b.color ?? "#ea580c" } as React.CSSProperties} />
            <div>
              <strong style={{ fontSize: 17 }}>{b.service_name}</strong> with {b.staff_name ? `${b.staff_name} · ${b.business_name}` : b.business_name}
              <div className="muted"><LocalTime iso={new Date(b.starts_at).toISOString()} endIso={new Date(b.ends_at).toISOString()} fallbackZone={b.timezone} /></div>
              <div className="faint">Booked for {b.customer_name} · {b.customer_email}</div>
            </div>
          </div>
          {!cancelled && (
            <div className="row" style={{ flexWrap: "wrap", justifyContent: "center" }}>
              <a href={`/api/ics/${token}`} className="btn btn-primary"><Icon name="download" size={16} /> Add to my calendar</a>
              {canChange && <Link href={`/booking/${token}/change`} className="btn"><Icon name="clock" size={16} /> Change time</Link>}
              {!past && b.status === "confirmed" && <CancelOwnBooking token={token} />}
            </div>
          )}
          {!cancelled && !past && !canChange && b.status === "confirmed" && (
            <p className="faint">Online changes close {b.cancel_hours} hours before the start. Please contact {b.business_name} to change this booking.</p>
          )}
          <p className="faint">Keep this page&apos;s link to change your plans later.</p>
        </div>
      </main>
    </div>
  );
}
