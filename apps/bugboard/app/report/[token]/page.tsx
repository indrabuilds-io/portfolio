import { notFound } from "next/navigation";
import { BrandMark } from "@p10/core/ui/shell.tsx";
import { PublicReportForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { projectByToken } from "@/lib/bugs.ts";
import { publicTemplates } from "@/lib/g13.ts";

export const metadata = { title: "Report a bug", robots: { index: false } };

export default async function Report({ params }: { params: Promise<{ token: string }> }) {
  await auth.ready();
  const p = await projectByToken((await params).token);
  if (!p) notFound();
  return (
    <main id="main" tabIndex={-1} className="pub">
      <div className="card pub-card">
        <div className="row"><BrandMark brand={brand} /><strong>{p.workspace_name}</strong><span className="faint">· {p.name}</span></div>
        <div>
          <h1 style={{ fontSize: 28 }}>Found a bug?</h1>
          <p className="muted" style={{ marginTop: 6 }}>Tell us what happened. A screenshot helps a lot: you can paste one with Ctrl + V.</p>
        </div>
        <PublicReportForm token={p.report_token} templates={await publicTemplates(p.id)} />
      </div>
    </main>
  );
}
