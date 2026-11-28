import { notFound } from "next/navigation";
import { BrandMark } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { PublicForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { countView, formByToken } from "@/lib/forms.ts";
import { canAnswer } from "@/lib/g14.ts";
import { UnlockForm } from "@/components/g14.tsx";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  await auth.ready();
  const f = await formByToken((await params).token);
  return { title: f?.title ?? "Form", robots: { index: false } };
}

export default async function PublicFormPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ embed?: string }> }) {
  await auth.ready();
  const f = await formByToken((await params).token);
  if (!f || f.status === "draft") notFound();
  const embed = (await searchParams).embed === "1";
  const gate = await canAnswer(f);
  if (f.status === "published" && gate.ok) await countView(f.id);
  return (
    <main id="main" tabIndex={-1} className={`pub ${embed ? "pub-embed" : ""}`}>
      <div className="card pub-card">
        <div className="pub-band" aria-hidden="true" />
        <div className="stack" style={{ gap: 6 }}>
          <p className="faint">{f.workspace_name}</p>
          <h1 className="pf-title">{f.title}</h1>
          {f.description && <p className="muted pf-desc">{f.description}</p>}
        </div>
        {f.status === "closed" ? (
          <div className="stack done" role="status">
            <span className="done-icon closed"><Icon name="clock" size={24} /></span>
            <h2>This form is closed</h2>
            <p className="muted">It no longer takes answers. Thanks for your interest.</p>
          </div>
        ) : !gate.ok && gate.need === "password" ? (
          <UnlockForm token={f.token} />
        ) : !gate.ok ? (
          <div className="stack done" role="status">
            <span className="done-icon closed"><Icon name="shield" size={24} /></span>
            <h2>Members only</h2>
            <p className="muted">This form is for members of {f.workspace_name}. Please <a className="strong-link" href="/login">sign in</a>, then open this link again.</p>
          </div>
        ) : (
          <PublicForm token={f.token} fields={f.fields} />
        )}
      </div>
      {!embed && <p className="made-with"><BrandMark brand={brand} size={20} /> Made with FormForge</p>}
    </main>
  );
}
