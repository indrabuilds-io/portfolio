import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ThemeToggle } from "@p10/core/ui/client.tsx";
import { LocalTime } from "@/components/LocalTime.tsx";
import { RescheduleWidget } from "@/components/CustomerChange.tsx";
import { auth } from "@/lib/auth.ts";
import { bookingByToken } from "@/lib/booking.ts";
import { canChangeOnline } from "@/lib/slots.ts";

export const metadata = { title: "Change your booking", robots: { index: false } };

export default async function Change({ params }: { params: Promise<{ token: string }> }) {
  await auth.ready();
  const { token } = await params;
  const b = await bookingByToken(token);
  if (!b) notFound();
  const open = b.status === "confirmed" && canChangeOnline(new Date(b.starts_at), b.cancel_hours);
  return (
    <div className="public">
      <header className="l-nav"><strong>{b.business_name}</strong><ThemeToggle /></header>
      <main id="main" tabIndex={-1} className="book-wrap">
        <div className="card widget stack">
          <Link href={`/booking/${token}`} className="btn btn-ghost btn-sm" style={{ justifySelf: "start" }}><Icon name="arrowLeft" size={14} /> Back to my booking</Link>
          <h1 style={{ fontSize: 24 }}>Change time: {b.service_name}</h1>
          <p className="muted">Now: <LocalTime iso={new Date(b.starts_at).toISOString()} endIso={new Date(b.ends_at).toISOString()} fallbackZone={b.timezone} /></p>
          {open ? <RescheduleWidget token={token} businessZone={b.timezone} />
            : <p className="form-error">Online changes close {b.cancel_hours} hours before the start. Please contact {b.business_name}.</p>}
        </div>
      </main>
    </div>
  );
}
