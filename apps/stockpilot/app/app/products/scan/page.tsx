import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ProductForm } from "@/components/forms.tsx";
import { ScanBox } from "@/components/g10.tsx";
import { auth } from "@/lib/auth.ts";
import { lookupCode } from "@/lib/g10.ts";
import { categories, suppliers } from "@/lib/inventory.ts";

export const metadata = { title: "Scan" };

/** Barcode / SKU lookup (G10): a match opens the product; no match offers to add it with the code filled in. */
export default async function Scan({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await auth.requireSession();
  const raw = ((await searchParams).code ?? "").slice(0, 60);
  const r = raw ? await lookupCode(s.workspaceId, raw) : null;
  if (r?.found) redirect(`/app/products/${r.found}?scanned=1`);
  const [sups, cats] = r?.check.ok ? await Promise.all([suppliers(s.workspaceId), categories(s.workspaceId)]) : [[], []];
  return (
    <>
      <PageHead title="Scan a barcode" sub="Use a USB or Bluetooth scanner, the camera, or type the code." />
      <div className="grid split">
        <section className="card card-pad stack">
          <ScanBox />
          {r && !r.check.ok && <p className="form-error" role="alert">{r.check.error}</p>}
          {r && r.check.ok && (
            <div className="stack" style={{ gap: 6 }}>
              <h2 style={{ fontSize: 16 }}>No product has <span className="mono">{r.check.code}</span></h2>
              <p className="faint" style={{ margin: 0 }}>{r.check.kind === "other" ? "Not a retail barcode, so it could be your own label." : `A valid ${r.check.kind} barcode.`} Add it as a new product, or put it on an existing product&apos;s Details.</p>
            </div>
          )}
        </section>
        {r && r.check.ok && (
          <section className="card card-pad stack" aria-label="Add this product">
            <h2 style={{ fontSize: 16 }}>Add it</h2>
            <ProductForm suppliers={sups} categories={cats} barcode={r.check.code} />
          </section>
        )}
      </div>
      <p style={{ marginTop: 16 }}><Link href="/app/products" className="strong-link"><Icon name="arrowLeft" size={14} /> All products</Link></p>
    </>
  );
}
