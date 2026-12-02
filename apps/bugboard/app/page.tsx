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
      headline="Bug reports that"
      highlight="actually get fixed."
      sub="Screenshots, steps and browser details in every report. Clear priorities, one owner per bug, and nothing closes as fixed until someone checks it."
      shot="/shot-light.png"
      signedIn={!!session}
      demo={demoAction}
      forWho={["Small dev teams", "QA testers", "Product owners"]}
      steps={["Report with a screenshot", "Set severity and owner", "Fix it in a release", "Verify and close"]}
      ai={{ does: "Suggests severity, labels and possible duplicates.", you: "You apply a suggestion with one click." }}
      trust={["Passwords and tokens in pasted logs are removed."]}
      faq={help.faq}
      features={[
        { icon: "upload", title: "Paste a screenshot", text: "Press Ctrl + V on the form, drag files in, or choose them. File types are checked from their bytes." },
        { icon: "sparkles", title: "AI triage", text: "Suggests a priority with a reason and finds older bugs that are the same problem." },
        { icon: "users", title: "One owner per bug", text: "Assign a teammate, or starting work assigns it to you. See everyone's open load." },
        { icon: "check", title: "Fix, then verify", text: "New → In progress → Fixed → Verified. Reopen with a reason if the fix did not work." },
        { icon: "external", title: "Public report form", text: "Share a link per project. Customers report bugs with a screenshot, no account needed." },
        { icon: "clock", title: "Full history", text: "Every status change, assignment and comment is kept with who and when." },
      ]}
      photos={["/photo-1.webp", "/photo-2.webp"]}
      tour={[
        { src: "/tour-1.jpg", title: "The project's pulse", text: "Open bugs, priorities and trends." },
        { src: "/tour-2.jpg", title: "Ship with confidence", text: "Every release and what is in it." },
        { src: "/tour-3.jpg", title: "Projects, organised", text: "Each project with its own board." },
      ]}
      phoneShot="/shot-phone.jpg"
      stack={["Next.js 16", "React 19", "TypeScript", "PostgreSQL", "Supabase Storage", "Row locking", "Claude API", "Playwright", "Vercel"]}
    />
  );
}
