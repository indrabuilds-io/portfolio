import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ContactList } from "@/components/pipeline.tsx";
import { ContactForm } from "@/components/pipeline-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { listContacts } from "@/lib/pipeline-data.ts";

export const metadata = { title: "Contacts" };

export default async function Contacts({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await auth.requireSession();
  const q = ((await searchParams).q ?? "").trim();
  const contacts = await listContacts(s.workspaceId, { q });
  return (
    <>
      <PageHead title="Contacts" sub="Recruiters, hiring managers and people who referred you.">
        <form action="/app/contacts" className="search-box" role="search">
          <Icon name="search" />
          <input className="input" type="search" name="q" defaultValue={q} placeholder="Name, company or role" aria-label="Search contacts" />
        </form>
      </PageHead>
      <div className="job-grid">
        <section className="card card-pad" aria-label="All contacts"><ContactList items={contacts} showJob /></section>
        <section className="card card-pad stack" aria-label="New contact">
          <h2 style={{ fontSize: 16 }}>Add a contact</h2>
          <ContactForm compact />
        </section>
      </div>
    </>
  );
}
