import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { CompanyForm } from "@/components/g15-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { getCompany } from "@/lib/g15.ts";

export const metadata = { title: "Company" };

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await auth.requireSession();
  const c = await getCompany(s.workspaceId, (await params).id);
  if (!c) notFound();
  return (
    <>
      <PageHead title={c.name} sub={c.verified ? `Verified: ${c.verify_note}` : "Not checked yet."}>
        <Link href="/app/companies" className="btn btn-ghost"><Icon name="arrowLeft" /> Companies</Link>
      </PageHead>
      <div className="grid cols-2" style={{ alignItems: "start" }}>
        <CompanyForm c={c} />
        <section className="card card-pad stack" aria-label="Jobs at this company" style={{ gap: 8 }}>
          <h2 style={{ fontSize: 16, margin: 0 }}>Jobs saved</h2>
          <ul className="plain-list">{c.jobs.map((j) => <li key={j.id}><Link href={`/app/jobs/${j.id}`} className="strong-link">{j.title}</Link> <span className="faint">· {j.status} · saved {j.saved}</span></li>)}</ul>
        </section>
      </div>
    </>
  );
}
