import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { money, num } from "@/components/bits.tsx";
import { LocationForm, TransferForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { listProducts, stockable } from "@/lib/inventory.ts";
import { listLocations, recentTransfers } from "@/lib/locations.ts";

export const metadata = { title: "Locations" };

const when = (d: Date) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(d));

export default async function Locations() {
  const s = await auth.requireSession();
  const [locs, products, transfers] = await Promise.all([listLocations(s.workspaceId), listProducts(s.workspaceId).then((l) => l.filter(stockable)), recentTransfers(s.workspaceId)]);
  return (
    <>
      <PageHead title="Locations" sub="Where your stock is, and moving it between places." />
      <div className="grid cols-3" style={{ marginBottom: 16 }}>
        {locs.map((l) => (
          <Link key={l.id} href={`/app/products?loc=${l.id}`} className="card stat lift">
            <div className="stat-label"><span className="sr-only">Location </span>{l.name}</div>
            <div className="stat-value">{num(l.units)} <span className="faint" style={{ fontSize: 14, fontWeight: 500 }}>units</span></div>
            <p className="faint">{l.products} products · {money(l.value_cents)} at cost</p>
          </Link>
        ))}
      </div>
      <div className="grid split">
        <section className="card" aria-label="Recent transfers">
          <h2 style={{ fontSize: 16, padding: "16px 18px 0" }}>Recent transfers</h2>
          {transfers.length === 0 ? <p className="faint" style={{ padding: 18 }}>No transfers yet.</p> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Transfer</th><th>Product</th><th>Route</th><th style={{ textAlign: "right" }}>Qty</th></tr></thead>
                <tbody>
                  {transfers.map((t, i) => (
                    <tr key={i}>
                      <td><span className="mono">TR-{t.number}</span><div className="faint">{when(t.created_at)} · {t.user_name}</div></td>
                      <td><Link href={`/app/products/${t.product_id}`} className="strong-link">{t.product}</Link></td>
                      <td className="muted">{t.from_name} → {t.to_name}</td>
                      <td className="num">{num(t.qty)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <div className="stack">
          <section className="card card-pad stack">
            <h2 style={{ fontSize: 16 }}>Move stock</h2>
            {locs.length < 2 ? <p className="faint">Add a second location to move stock between them.</p>
              : <TransferForm products={products.map((p) => ({ id: p.id, label: `${p.name} (${p.sku})` }))} locations={locs} />}
          </section>
          <section className="card card-pad stack">
            <h2 style={{ fontSize: 16 }}>Add a location</h2>
            <LocationForm />
          </section>
        </div>
      </div>
    </>
  );
}
