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
      headline="Clean messy data"
      highlight="in minutes."
      sub="Drop in a CSV or Excel export. See every problem, fix it with one click, and download clean data. Your original file is never changed."
      shot="/shot-light.png"
      signedIn={!!session}
      demo={demoAction}
      forWho={["Operations teams", "Analysts", "Anyone with messy spreadsheets"]}
      steps={["Upload a CSV or Excel file", "See the problems found", "Preview each fix", "Download the clean file"]}
      ai={{ does: "Turns a plain-English request into a cleaning step.", you: "You see a preview before anything changes." }}
      trust={["Your original file is never changed."]}
      faq={help.faq}
      features={[
        { icon: "upload", title: "CSV and Excel", text: "Commas, semicolons and tabs are detected. Excel files are read without any add-ons." },
        { icon: "search", title: "Finds the problems", text: "Extra spaces, duplicates, numbers stored as text, mixed date formats, bad emails, blanks." },
        { icon: "eye", title: "Preview before you change", text: "Every fix shows the exact cells and rows it would change, before and after. Nothing changes until you apply it." },
        { icon: "clock", title: "Recipes you can reuse", text: "Every fix is an undoable step. Save the steps and run them on next month's file; missing columns are shown first." },
        { icon: "shield", title: "Quality score and report", text: "A score from filled, valid, unique and tidy cells, plus a processing report you can download." },
        { icon: "download", title: "Export", text: "Download clean CSV or Excel. Formula injection is blocked in every export." },
      ]}
      photos={["/photo-1.webp", "/photo-2.webp"]}
      tour={[
        { src: "/tour-1.jpg", title: "A health score for your data", text: "Problems found, and fixed step by step." },
        { src: "/tour-2.jpg", title: "A report you can share", text: "What changed, and why." },
        { src: "/tour-3.jpg", title: "Compare two uploads", text: "See what is new, gone or different." },
      ]}
      phoneShot="/shot-phone.jpg"
      stack={["Next.js 16", "React 19", "TypeScript", "PostgreSQL JSONB", "Own CSV + XLSX parser", "Vitest", "Vercel"]}
    />
  );
}
