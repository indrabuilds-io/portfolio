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
      headline="Send the invoice."
      highlight="Get paid."
      sub="Professional invoices in a minute, a link your client can open, a clean PDF, and a clear view of who still owes you."
      shot="/shot-light.png"
      signedIn={!!session}
      demo={demoAction}
      forWho={["Freelancers", "Small agencies", "Consultants"]}
      steps={["Create an invoice", "Send the link", "Record the payment", "Match your bank statement"]}
      ai={{ does: "Reads supplier bills and drafts payment reminders.", you: "You check every value and send it yourself." }}
      trust={["Clients see only their own invoice link."]}
      faq={help.faq}
      features={[
        { icon: "file", title: "Invoices in a minute", text: "Lines with quantities, prices and tax rates. Totals update as you type." },
        { icon: "download", title: "Clean PDFs", text: "A proper A4 invoice, generated on the server with no extra software." },
        { icon: "external", title: "Client link", text: "Share a private link. See when the client has opened it." },
        { icon: "check", title: "Payments", text: "Record full or part payments. Status changes to Paid, Part paid or Overdue by itself." },
        { icon: "tag", title: "Expenses", text: "Log what you spend by category and see profit for the month." },
        { icon: "grid", title: "Money overview", text: "Outstanding, overdue by age, six months of money in and out." },
      ]}
      photos={["/photo-1.webp", "/photo-2.webp"]}
      tour={[
        { src: "/tour-1.jpg", title: "Every invoice, clear", text: "Paid, due and overdue at a glance." },
        { src: "/tour-2.jpg", title: "Clients in one place", text: "Balances and history for each client." },
        { src: "/tour-3.jpg", title: "Match the bank", text: "Payments matched to the right invoice." },
      ]}
      phoneShot="/shot-phone.jpg"
      stack={["Next.js 16", "React 19", "TypeScript", "PostgreSQL", "Own PDF writer", "Vitest", "Vercel"]}
    />
  );
}
