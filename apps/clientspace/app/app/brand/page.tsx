import { PageHead } from "@p10/core/ui/shell.tsx";
import { BrandForm } from "@/components/g8-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { getBrand } from "@/lib/g8.ts";
import { brandName, canManageAccess } from "@/lib/g8-rules.ts";

export const metadata = { title: "Brand" };

/** Agency brand (G8): the name, colour and logo every client portal shows. */
export default async function Brand() {
  const s = await auth.requireSession();
  const b = await getBrand(s.workspaceId);
  const name = brandName(b, s.workspaceName);
  return (
    <>
      <PageHead title="Brand" sub="What your clients see at the top of their portal." />
      <div className="grid split" style={{ alignItems: "start" }}>
        {canManageAccess(s.role)
          ? <BrandForm name={b?.agency_name ?? ""} accent={b?.accent ?? "#0f766e"} hasLogo={!!b?.logo_key} workspace={s.workspaceName} />
          : <p className="card card-pad faint">Only owners and admins can change the brand.</p>}
        <section className="card card-pad stack" aria-label="Portal preview" style={{ gap: 10 }}>
          <h2 style={{ fontSize: 15, margin: 0 }}>Preview</h2>
          <div className="brand-preview" style={{ borderTop: `4px solid ${b?.accent ?? "#0f766e"}` }}>
            {b?.logo_key
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={`/api/brand/logo?v=${encodeURIComponent(b.logo_key.slice(-8))}`} alt={`${name} logo`} height={32} />
              : <span className="client-logo" style={{ background: b?.accent ?? "#0f766e" }}>{name.slice(0, 2).toUpperCase()}</span>}
            <div><strong>Client name</strong><div className="faint">Shared by {name}</div></div>
          </div>
        </section>
      </div>
    </>
  );
}
