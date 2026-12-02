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
      headline="Answer every customer"
      highlight="on time."
      sub="One shared inbox for support tickets. Reply, add private notes, assign teammates and never miss a deadline."
      shot="/shot-light.png"
      signedIn={!!session}
      demo={demoAction}
      forWho={["Small support teams", "Shared-inbox users", "Founders who answer customers"]}
      steps={["Customer writes in", "Ticket shows past answers", "You send a reviewed reply", "Late tickets escalate"]}
      ai={{ does: "Drafts a reply, a summary and a priority.", you: "Nothing is sent until you send it." }}
      trust={["Customers see only their own tickets."]}
      faq={help.faq}
      features={[
        { icon: "mail", title: "Shared inbox", text: "Smart views: open, mine, unassigned, urgent. Search by name, email, number or any word." },
        { icon: "sparkles", title: "AI-drafted replies", text: "One click drafts a reply from the conversation. You always check it before it is sent." },
        { icon: "clock", title: "Response targets", text: "Each priority has a first-reply target. Late tickets are flagged in red." },
        { icon: "users", title: "Assign the team", text: "Assign tickets, see each agent's open work and what they solved this week." },
        { icon: "external", title: "Customer form", text: "A public support form and a private status page where customers can reply." },
        { icon: "grid", title: "Overview", text: "New vs solved per day, open tickets by priority and average first-reply time." },
      ]}
      photos={["/photo-1.webp", "/photo-2.webp"]}
      tour={[
        { src: "/tour-1.jpg", title: "The week at a glance", text: "Open tickets, reply times and ratings." },
        { src: "/tour-2.jpg", title: "Answers before they ask", text: "A knowledge base customers can search." },
        { src: "/tour-3.jpg", title: "Know every customer", text: "Tickets and history in one list." },
      ]}
      phoneShot="/shot-phone.jpg"
      stack={["Next.js 16", "React 19", "TypeScript", "PostgreSQL", "Server actions", "Rate limiting", "Claude API", "Vercel"]}
    />
  );
}
