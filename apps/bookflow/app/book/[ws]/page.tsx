import { notFound } from "next/navigation";
import { BrandMark } from "@p10/core/ui/shell.tsx";
import { ThemeToggle } from "@p10/core/ui/client.tsx";
import { BookingWidget } from "@/components/BookingWidget.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { publicBusiness } from "@/lib/booking.ts";

export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }) {
  await auth.ready();
  const b = await publicBusiness((await params).ws);
  return { title: b ? `Book with ${b.settings.business_name}` : "Booking" };
}

export default async function BookPage({ params }: { params: Promise<{ ws: string }> }) {
  await auth.ready();
  const { ws } = await params;
  const b = await publicBusiness(ws);
  if (!b) notFound();
  return (
    <div className="public">
      <header className="l-nav">
        <div className="row" style={{ gap: 12 }}>
          <span className="biz-logo">{b.settings.business_name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}</span>
          <strong>{b.settings.business_name}</strong>
        </div>
        <ThemeToggle />
      </header>
      <main id="main" tabIndex={-1} className="book-wrap">
        <div className="stack" style={{ gap: 6, marginBottom: 18 }}>
          <h1 style={{ fontSize: 30 }}>Book a time</h1>
          <p className="muted">Pick a service and a time that works for you. You will get a confirmation right away.</p>
        </div>
        {b.services.length === 0 ? (
          <p className="card card-pad">No services are open for booking right now.</p>
        ) : (
          <BookingWidget staff={b.staff} wsId={ws} services={b.services} businessZone={b.settings.timezone} businessName={b.settings.business_name} questions={b.questions} />
        )}
        <p className="faint row" style={{ justifyContent: "center", marginTop: 24, gap: 8 }}>
          <BrandMark brand={brand} size={20} /> Booking by BookFlow
        </p>
      </main>
    </div>
  );
}
