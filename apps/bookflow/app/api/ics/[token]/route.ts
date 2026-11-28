import { auth } from "@/lib/auth.ts";
import { bookingByToken, icsFor } from "@/lib/booking.ts";

/** Calendar file for a booking, reachable only with the booking's secret token. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  await auth.ready();
  const b = await bookingByToken((await params).token);
  if (!b) return new Response("Not found", { status: 404 });
  return new Response(icsFor(b), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="appointment.ics"',
      "Cache-Control": "private, no-store",
    },
  });
}
