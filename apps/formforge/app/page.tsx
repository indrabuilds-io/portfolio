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
      headline="Build a form in minutes,"
      highlight="see answers as charts."
      sub="Nine question types, a live preview while you build, one link to share, and results that summarize themselves."
      shot="/shot-light.png"
      signedIn={!!session}
      demo={demoAction}
      forWho={["Teams that collect requests", "Event hosts", "Small businesses"]}
      steps={["Build or describe a form", "Share the link", "Answers are routed", "Approve and export"]}
      ai={{ does: "Drafts a whole form from one sentence.", you: "You edit it and decide when to publish." }}
      trust={["Private forms: password or members only."]}
      faq={help.faq}
      features={[
        { icon: "list", title: "Drag-free builder", text: "Add questions, reorder, copy and require them. The preview updates as you type." },
        { icon: "check", title: "Nine question types", text: "Text, email, number with limits, single and multiple choice, stars, date and yes/no." },
        { icon: "shield", title: "Checked on the server", text: "Every answer is validated against the form again, so nobody can send made-up options." },
        { icon: "external", title: "Share or embed", text: "A secret public link per form, plus a copy-paste embed for any website." },
        { icon: "grid", title: "Analytics", text: "Views, completion rate, answers per day, and a chart for every question." },
        { icon: "sparkles", title: "AI summaries", text: "Turns hundreds of written answers into a few themes with counts and real quotes. CSV export too." },
      ]}
      photos={["/photo-1.webp", "/photo-2.webp"]}
      tour={[
        { src: "/tour-1.jpg", title: "Build forms visually", text: "Questions, logic and look in one editor." },
        { src: "/tour-2.jpg", title: "Read every response", text: "Each answer, neatly laid out." },
        { src: "/tour-3.jpg", title: "A form people enjoy", text: "Clean, quick and phone-friendly." },
      ]}
      phoneShot="/shot-phone.jpg"
      stack={["Next.js 16", "React 19", "TypeScript", "PostgreSQL JSONB", "Server-side validation", "Claude API", "Vitest", "Playwright", "Vercel"]}
    />
  );
}
