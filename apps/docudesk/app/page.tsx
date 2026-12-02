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
      headline="Find any document"
      highlight="in seconds."
      sub="Upload PDFs and notes. Search every word. Ask questions and get answers with the exact page."
      shot="/shot-light.png"
      signedIn={!!session}
      demo={demoAction}
      forWho={["Small offices", "HR and legal teams", "Anyone with many PDFs"]}
      steps={["Upload your files", "Text is read page by page", "Search or ask a question", "Open the exact page"]}
      ai={{ does: "Answers questions from your files and points to the page.", you: "You open the source page and decide." }}
      trust={["Files are shown only to signed-in members."]}
      faq={help.faq}
      features={[
        { icon: "upload", title: "Drag-and-drop upload", text: "PDF, TXT, Markdown and CSV. Text is read out of every page automatically." },
        { icon: "search", title: "Full-text search", text: "Postgres full-text search ranks titles first and highlights the matching lines." },
        { icon: "sparkles", title: "Ask your documents", text: "Ask a question in plain English. Get the answer with links to the source pages." },
        { icon: "folder", title: "Folders and tags", text: "Organise by team or project. Filter the library with one click." },
        { icon: "shield", title: "Private workspaces", text: "Every query is scoped to your workspace. Files are served only to signed-in members." },
        { icon: "clock", title: "Activity history", text: "See who uploaded, renamed, moved or deleted what, and when." },
      ]}
      photos={["/photo-1.webp", "/photo-2.webp"]}
      tour={[
        { src: "/tour-1.jpg", title: "Ask your docs", text: "Plain-English answers, with the page they came from." },
        { src: "/tour-2.jpg", title: "Every detail, beside the file", text: "Summary, facts and versions in one view." },
        { src: "/tour-3.jpg", title: "Nothing gets lost", text: "Every upload, rename and delete, recorded." },
      ]}
      phoneShot="/shot-phone.jpg"
      stack={["Next.js 16", "React 19", "TypeScript", "PostgreSQL full-text search", "Supabase Storage", "Claude API (optional)", "Vercel"]}
    />
  );
}
