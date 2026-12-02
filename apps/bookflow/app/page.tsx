import { after } from "next/server";
import { Landing } from "@p10/core/ui/shell.tsx";
import { auth } from "@/lib/auth.ts";
import { brand, help } from "@/lib/brand.ts";
import { demoAction } from "./actions.ts";

export default async function Home() {
  const session = await auth.getSession().catch(() => null);
  // Get a ready-made demo waiting while the visitor reads, so "Try the live demo" opens at once.
  if (!session) after(() => auth.warmDemo().catch(() => {}));
  return (
    <Landing
      brand={brand}
      headline="Let clients book you"
      highlight="while you sleep."
      sub="A booking page with your services and opening hours. Clients pick a time in their own time zone. Your calendar fills itself."
      shot="/shot-light.png"
      signedIn={!!session}
      demo={demoAction}
      forWho={["Salons and studios", "Clinics", "Coaches"]}
      steps={["Set services and hours", "Share your booking link", "Clients pick a free time", "Reminders and rebooking"]}
      ai={{ does: "Summarises your day and suggests free times.", you: "You confirm every change." }}
      trust={["Clients change a booking only with their private link."]}
      faq={help.faq}
      features={[
        { icon: "external", title: "Public booking page", text: "Service, day, time, details: four steps and the client is booked." },
        { icon: "clock", title: "Time zones done right", text: "Visitors see times in their zone, daylight-saving changes included." },
        { icon: "shield", title: "No double bookings", text: "Every booking is re-checked inside a locked database transaction." },
        { icon: "grid", title: "Week calendar", text: "See the week at a glance, with open hours, days off and the current time." },
        { icon: "settings", title: "Your rules", text: "Breaks between bookings, minimum notice, how far ahead and lunch breaks." },
        { icon: "download", title: "Calendar files", text: "Clients add the booking to Google, Apple or Outlook with one click, and can cancel." },
      ]}
      photos={["/photo-1.webp", "/photo-2.webp"]}
      tour={[
        { src: "/tour-1.jpg", title: "Every booking, in order", text: "The days ahead, grouped and clear." },
        { src: "/tour-2.jpg", title: "Services, your way", text: "Length, price and buffers for each one." },
        { src: "/tour-3.jpg", title: "One link to book", text: "Share it. Clients pick a free time." },
      ]}
      phoneShot="/shot-phone.jpg"
      stack={["Next.js 16", "React 19", "TypeScript", "PostgreSQL", "Intl time zones", "Vitest", "Vercel"]}
    />
  );
}
