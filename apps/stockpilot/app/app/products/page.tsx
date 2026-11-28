import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { StockBadge, money, num } from "@/components/bits.tsx";
import { ProductForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { categories, listProducts, statusOf, stockable, suppliers } from "@/lib/inventory.ts";
import { listLocations } from "@/lib/locations.ts";
import { listViews } from "@p10/core/views.ts";
import { queryOf } from "@p10/core/views-rules.ts";
import { SavedViews } from "@p10/core/ui/saved-views.tsx";
import { BulkBar, BulkCheck } from "@p10/core/ui/bulk.tsx";
import { removeViewAction, saveViewAction } from "../../account-actions.ts";
import { bulkProductsAction } from "../../actions.ts";

export const metadata = { title: "Products" };

type SP = Promise<Record<string, string | undefined>>;

export default async function Products({ searchParams }: { searchParams: SP }) {
  const s = await auth.requireSession();
  const sp = await searchParams;
  const q = sp.q ?? "";
  const locs = await listLocations(s.workspaceId);
  const loc = locs.find((l) => l.id === sp.loc);
  const [list, cats, sups] = await Promise.all([
    listProducts(s.workspaceId, { q, category: sp.category, status: sp.status, sort: sp.sort, location: loc?.id }),
    categories(s.workspaceId),
    suppliers(s.workspaceId),
  ]);
  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(q && { q }), ...(sp.category && { category: sp.category }), ...(sp.status && { status: sp.status }), ...(sp.sort && { sort: sp.sort }), ...(sp.loc && { loc: sp.loc }), ...patch });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    return p.size ? `/app/products?${p}` : "/app/products";
  };
  return (
    <>
      <PageHead title="Products" sub={`${list.length} shown${loc ? ` · stock at ${loc.name}` : ""}`}>
        <form action="/app/products" className="search-box" role="search">
          <Icon name="search" />
          <input className="input" type="search" name="q" defaultValue={q} placeholder="Search name, SKU or barcode" aria-label="Search products" />
        </form>
        <Link href="/app/products/scan" className="btn">Scan</Link>
        <details className="pop">
          <summary className="btn btn-primary"><Icon name="plus" /> New product</summary>
          <div className="card card-pad pop-body" style={{ width: 560 }}>
            <ProductForm suppliers={sups} categories={cats} />
          </div>
        </details>
      </PageHead>
      <SavedViews path="/app/products" current={queryOf(sp)} views={await listViews(auth.app, s, "/app/products")} save={saveViewAction} remove={removeViewAction} />

      <div className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <nav className="tabs" aria-label="Filter by stock">
          <Link href={href({ status: "" })} aria-current={!sp.status}>All</Link>
          <Link href={href({ status: "low" })} aria-current={sp.status === "low"}>Low & out</Link>
          <Link href={href({ status: "out" })} aria-current={sp.status === "out"}>Out of stock</Link>
        </nav>
        {locs.length > 1 && (
          <nav className="tabs" aria-label="Filter by location">
            <Link href={href({ loc: "" })} aria-current={!loc}>All locations</Link>
            {locs.map((l) => <Link key={l.id} href={href({ loc: l.id })} aria-current={loc?.id === l.id}>{l.name}</Link>)}
          </nav>
        )}
        <nav className="tabs" aria-label="Filter by category">
          <Link href={href({ category: "" })} aria-current={!sp.category}>Every category</Link>
          {cats.map((c) => <Link key={c} href={href({ category: c })} aria-current={sp.category === c}>{c}</Link>)}
        </nav>
      </div>

      <BulkBar id="bulk-products" noun={["product", "products"]} action={bulkProductsAction} ops={[{ value: "archive", label: "Archive", danger: true }]} />
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="tag" title="No products match" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th><Link href={href({ sort: sp.sort === "stock" ? "" : "stock" })}>On hand {sp.sort === "stock" && "↑"}</Link></th>
                  <th className="hide-sm">Available</th>
                  <th className="hide-sm">Price</th>
                  <th className="hide-sm"><Link href={href({ sort: sp.sort === "value" ? "" : "value" })}>Stock value {sp.sort === "value" && "↓"}</Link></th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => {
                  // A variant right under its product is shown indented with just its options; alone (filtered), it keeps the full name.
                  const under = !!p.parent_id && list.some((x) => x.id === p.parent_id);
                  return (
                  <tr key={p.id} className={under ? "variant-row" : undefined}>
                    <td>
                      <BulkCheck form="bulk-products" id={p.id} label={p.name} />{" "}
                      <Link href={`/app/products/${p.id}`} className="strong-link">{under ? Object.values(p.options).join(" / ") : p.name}</Link>
                      <div className="faint"><span className="mono">{p.sku}</span> · {p.variant_count > 0 ? `${p.variant_count} variants` : p.category || "No category"}{p.barcode && <> · <span className="mono">{p.barcode}</span></>}</div>
                    </td>
                    <td className="num">{num(p.on_hand)}{p.incoming > 0 && <span className="faint"> (+{p.incoming})</span>}</td>
                    <td className="hide-sm num" title="On hand minus open sales orders">{num(p.on_hand - p.committed)}</td>
                    <td className="hide-sm muted">{money(p.price_cents)}</td>
                    <td className="hide-sm num">{money(Math.max(0, p.on_hand) * p.cost_cents)}</td>
                    <td>{stockable(p) ? <StockBadge status={statusOf(p)} onHand={p.on_hand} /> : <span className="badge">Group</span>}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
