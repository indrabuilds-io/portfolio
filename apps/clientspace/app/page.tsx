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
      headline="Clients approve work"
      highlight="in one click."
      sub="Give every client a private space for files and approvals. No more lost email threads or 'which version is final?'."
      shot="/shot-light.png"
      signedIn={!!session}
      demo={demoAction}
      forWho={["Freelancers", "Agencies", "Consultants"]}
      steps={["Invite a client", "Share files and requests", "Client approves in the portal", "Track progress together"]}
      trust={["Each client sees only their own portal."]}
      faq={help.faq}
      features={[
        { icon: "briefcase", title: "Private client spaces", text: "Each client opens their own portal with a secret link. No account to create." },
        { icon: "check", title: "One-click approvals", text: "Clients approve or request changes with a comment. You see it instantly." },
        { icon: "file", title: "Versions", text: "Send version 2, 3, 4 after feedback. The whole conversation stays together." },
        { icon: "upload", title: "File sharing", text: "Both sides upload files. Images and PDFs preview right in the browser." },
        { icon: "shield", title: "Safe by design", text: "File types are checked from their bytes, links can be replaced at any time." },
        { icon: "clock", title: "Activity log", text: "Every upload, approval and comment is recorded with who and when." },
      ]}
      photos={["/photo-1.webp", "/photo-2.webp"]}
      tour={[
        { src: "/tour-1.jpg", title: "One space per client", text: "Files, milestones and messages together." },
        { src: "/tour-2.jpg", title: "Approvals without email", text: "See what is waiting, and who signed off." },
        { src: "/tour-3.jpg", title: "Your brand, everywhere", text: "Your logo and colours on every client page." },
      ]}
      phoneShot="/shot-phone.jpg"
      stack={["Next.js 16", "React 19", "TypeScript", "PostgreSQL", "Supabase Storage", "Secure share links", "Vercel"]}
    />
  );
}
