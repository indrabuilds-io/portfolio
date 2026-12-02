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
      headline="A remote job search"
      highlight="built on evidence."
      sub="See if a job is open to you from India, with the sentence that says so. See how your skills and live projects match it. Track every application and send only what you approved."
      shot="/shot-light.png"
      signedIn={!!session}
      demo={demoAction}
      forWho={["Developers looking for work", "Remote job seekers", "Career switchers"]}
      steps={["Add jobs you found", "See how well you match", "Approve each draft", "Track every application"]}
      ai={{ does: "Drafts cover letters and replies from your real skills.", you: "Nothing is ever sent for you." }}
      trust={["Jobs come only from sources whose terms allow it."]}
      faq={help.faq}
      features={[
        { icon: "shield", title: "Can you apply from India?", text: "India-eligible, worldwide, region, restricted or not stated, always with the sentence it is based on. Working hours shown in IST." },
        { icon: "check", title: "Match with portfolio proof", text: "Every skill the job asks for, your level, and the live projects that prove it. The score explains itself." },
        { icon: "grid", title: "Pipeline and follow-ups", text: "Saved → applied → interviewing → offer, with history, suggested reminders and the people you talked to." },
        { icon: "file", title: "Drafts you approve", text: "Cover letters and messages from your own facts. A claims check blocks invented skills, projects and numbers. Nothing is sent for you." },
        { icon: "eye", title: "Warning signs", text: "Fees, crypto pay, chat-app-only contact and requests for bank details are flagged with the exact sentence." },
        { icon: "external", title: "Sources you checked", text: "Paste, CSV or a feed file, but feeds only from sources whose terms you read. No scraping." },
      ]}
      photos={["/photo-1.webp", "/photo-2.webp"]}
      tour={[
        { src: "/tour-1.jpg", title: "Your whole pipeline", text: "Every application, from saved to offer." },
        { src: "/tour-2.jpg", title: "Companies you follow", text: "Notes and open roles in one list." },
        { src: "/tour-3.jpg", title: "People who can help", text: "Contacts linked to companies and jobs." },
      ]}
      phoneShot="/shot-phone.jpg"
      stack={["Next.js 16", "React 19", "TypeScript", "PostgreSQL", "Text parsing", "Playwright", "Vercel"]}
    />
  );
}
