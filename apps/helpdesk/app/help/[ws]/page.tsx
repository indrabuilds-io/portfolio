import { notFound } from "next/navigation";
import { BrandMark } from "@p10/core/ui/shell.tsx";
import Link from "next/link";
import { Icon } from "@p10/core/ui/icons.tsx";
import { PublicTicketForm } from "@/components/forms.tsx";
import { FormSuggestions } from "@/components/kb-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { workspaceForForm } from "@/lib/tickets.ts";

export const metadata = { title: "Contact support" };

export default async function HelpForm({ params }: { params: Promise<{ ws: string }> }) {
  await auth.ready();
  const ws = await workspaceForForm((await params).ws);
  if (!ws) notFound();
  return (
    <main id="main" tabIndex={-1} className="pub">
      <div className="card pub-card">
        <div className="row between" style={{ flexWrap: "wrap", gap: 10 }}>
          <div className="row"><BrandMark brand={brand} /><strong>{ws.name} support</strong></div>
          <Link href={`/help/${ws.id}/articles`} className="btn btn-ghost btn-sm"><Icon name="file" size={14} /> Browse help articles</Link>
        </div>
        <div>
          <h1 style={{ fontSize: 28 }}>How can we help?</h1>
          <p className="muted" style={{ marginTop: 6 }}>
            We usually reply within a few hours. You will get a private link to follow your request.
          </p>
        </div>
        <FormSuggestions ws={ws.id} formId="ticket-form" />
        <PublicTicketForm ws={ws.id} />
      </div>
    </main>
  );
}
