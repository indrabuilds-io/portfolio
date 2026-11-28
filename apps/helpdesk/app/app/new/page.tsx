import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { NewTicketForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { members } from "@/lib/tickets.ts";
import { listTemplates } from "@/lib/settings.ts";

export const metadata = { title: "New ticket" };

export default async function NewTicket() {
  const s = await auth.requireSession();
  const [team, templates] = await Promise.all([members(s.workspaceId), listTemplates(s.workspaceId)]);
  return (
    <>
      <PageHead title="New ticket" sub="Log a request that came in by phone, chat or email.">
        <Link href="/app" className="btn btn-ghost"><Icon name="arrowLeft" /> Inbox</Link>
      </PageHead>
      <NewTicketForm agents={team.map((m) => ({ id: m.id, name: m.name }))} templates={templates} />
    </>
  );
}
