import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Sparkline, StockBadge, money, num } from "@/components/bits.tsx";
import { AdjustForm, ProductForm, ReturnForm } from "@/components/forms.tsx";
import { productReturns, stockByLocation } from "@/lib/locations.ts";
import { RISK_LABEL, plan } from "@/lib/planning.ts";
import { productBatches } from "@/lib/batches.ts";
import { expiryState } from "@/lib/checks.ts";
import { auth } from "@/lib/auth.ts";
import { categories, getProduct, movements, statusOf, suppliers } from "@/lib/inventory.ts";
import { archiveAction } from "../../../actions.ts";
import { stockable } from "@/lib/inventory.ts";
import { productDemand, variantsOf } from "@/lib/g10.ts";
import { DemandBars, TrendBadge } from "@/components/demand.tsx";
import { VariantsForm } from "@/components/g10.tsx";

type Props = { params: Promise<{ id: string }>; searchParams?: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props) {
  const s = await auth.getSession();
  const p = s ? await getProduct(s.workspaceId, (await params).id) : null;
  return { title: p?.name ?? "Product" };
}

const KIND: Record<string, string> = { initial: "Opening count", receive: "Received", ship: "Shipped", adjust: "Adjusted", transfer: "Moved", return: "Returned" };
const when = (d: Date) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(d));

export default async function ProductPage({ params, searchParams }: Props) {
  const s = await auth.requireSession();
  const p = await getProduct(s.workspaceId, (await params).id);
  if (!p) notFound();
  const scanned = (await searchParams)?.scanned === "1";
  const group = !stockable(p);
  const [variants, demand] = await Promise.all([p.parent_id ? Promise.resolve([]) : variantsOf(s.workspaceId, p.id), productDemand(s.workspaceId, p.id)]);
  const [history, sups, cats, byLoc, returns] = await Promise.all([
    movements(s.workspaceId, p.id), suppliers(s.workspaceId), categories(s.workspaceId), stockByLocation(s.workspaceId, p.id), productReturns(s.workspaceId, p.id),
  ]);
  const batches = await productBatches(s.workspaceId, p.id);
  const todayIso = new Date().toISOString().slice(0, 10);
  const pl = plan(p, new Date().toISOString().slice(0, 10));
  const weeksLeft = p.sold_30 > 0 ? (p.on_hand / (p.sold_30 / 30)) / 7 : null;
  const status = statusOf(p);
  return (
    <>
      <div className="row between" style={{ marginBottom: 18, flexWrap: "wrap", gap: 12 }}>
        <div className="row" style={{ gap: 12 }}>
          <Link href="/app/products" className="btn btn-ghost btn-icon" aria-label="All products"><Icon name="arrowLeft" /></Link>
          <div>
            <p className="faint mono">{p.sku} · {p.category}{p.barcode && ` · ${p.barcode}`}</p>
            <h1 className="page-title" style={{ fontSize: 26 }}>{p.name}</h1>
            {p.parent_id && <p className="faint" style={{ margin: 0 }}>Variant of <Link href={`/app/products/${p.parent_id}`} className="strong-link">{p.parent_name}</Link> · {Object.entries(p.options).map(([k, v]) => `${k} ${v}`).join(", ")}</p>}
          </div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          {scanned && <span className="badge badge-ok">Found by barcode</span>}
          {group ? <span className="badge">Group of {p.variant_count} variants</span> : <StockBadge status={status} onHand={p.on_hand} />}
        </div>
      </div>

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <div className="card stat"><div className="stat-label">On hand</div><div className="stat-value">{num(p.on_hand)}</div></div>
        <div className="card stat"><div className="stat-label">Available to sell</div><div className="stat-value">{num(p.on_hand - p.committed)}</div><p className="faint">{p.committed} on open sales orders</p></div>
        <div className="card stat"><div className="stat-label">On the way</div><div className="stat-value">{num(p.incoming)}</div></div>
        <div className="card stat"><div className="stat-label">Lasts about</div><div className="stat-value">{weeksLeft === null ? "—" : weeksLeft < 1 ? "< 1 wk" : `${weeksLeft.toFixed(1)} wk`}</div><p className="faint">{p.sold_30} sold in 30 days</p></div>
      </div>

      <div className="grid split">
        <div className="stack">
          <section className="card card-pad stack">
            <div className="row between"><h2 style={{ fontSize: 16 }}>Stock level</h2><span className="faint">Reorder at {p.reorder_point}</span></div>
            <Sparkline points={history.map((h) => h.balance)} />
          </section>
          {demand && (
            <section className="card card-pad stack" aria-label="Demand trend">
              <div className="row between"><h2 style={{ fontSize: 16 }}>Demand trend{group && " (all variants)"}</h2><TrendBadge trend={demand.trend} change={demand.change} /></div>
              <DemandBars series={demand.series} label="Units shipped per week" />
              <ul className="plan-reasons">{demand.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            </section>
          )}
          <section className="card">
            <h2 style={{ fontSize: 16, padding: "16px 18px 0" }}>History</h2>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>When</th><th>What</th><th className="hide-sm">By</th><th style={{ textAlign: "right" }}>Change</th><th style={{ textAlign: "right" }}>Balance</th></tr></thead>
                <tbody>
                  {[...history].reverse().map((h) => (
                    <tr key={h.id}>
                      <td className="muted" style={{ whiteSpace: "nowrap" }}>{when(h.created_at)}</td>
                      <td>
                        {KIND[h.kind]}{h.location && byLoc.length > 1 && <span className="faint"> @ {h.location}</span>}
                        {h.order_id ? <> · <Link href={`/app/orders/${h.order_id}`} className="strong-link">{h.reason}</Link></> : h.reason && <span className="faint"> · {h.reason}</span>}
                      </td>
                      <td className="hide-sm muted">{h.user_name}</td>
                      <td className={`num qty ${h.qty > 0 ? "plus" : "minus"}`}>{h.qty > 0 ? "+" : ""}{num(h.qty)}</td>
                      <td className="num"><strong>{num(h.balance)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        <div className="stack">
          {!p.parent_id && (
            <section className="card card-pad stack" aria-label="Variants">
              <h2 style={{ fontSize: 16 }}>Variants</h2>
              {variants.map((v) => (
                <div key={v.id} className="row between" style={{ gap: 8 }}>
                  <Link href={`/app/products/${v.id}`} className="strong-link">{Object.values(v.options).join(" / ")}</Link>
                  <span className="row" style={{ gap: 6 }}><span className="faint mono">{v.sku}</span><StockBadge status={statusOf(v)} onHand={v.on_hand} /></span>
                </div>
              ))}
              <VariantsForm productId={p.id} hasVariants={variants.length > 0} />
            </section>
          )}
          {!group && <>
          <section className={`card card-pad stack plan plan-${pl.risk}`} aria-label="Reorder planning">
            <div className="row between"><h2 style={{ fontSize: 16 }}>Reorder planning</h2><span className={`badge risk-${pl.risk}`}>{RISK_LABEL[pl.risk]}</span></div>
            <ul className="plan-reasons">{pl.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            {!p.supplier_id && <p className="faint" style={{ margin: 0, fontSize: 13 }}>Pick a supplier below to use their delivery time.</p>}
          </section>
          </>}
          {!group && byLoc.length > 1 && (
            <section className="card card-pad stack" aria-label="Stock by location" style={{ gap: 8 }}>
              <h2 style={{ fontSize: 16 }}>By location</h2>
              {byLoc.map((l) => <div key={l.id} className="row between"><span>{l.name}</span><strong className="num">{num(l.on_hand)}</strong></div>)}
            </section>
          )}
          {batches.length > 0 && (
            <section className="card card-pad stack" aria-label="Batches" style={{ gap: 8 }}>
              <h2 style={{ fontSize: 16 }}>Batches</h2>
              {batches.map((b, i) => {
                const st = expiryState(b.expires_on, todayIso);
                return (
                  <div key={i} className="row between" style={{ gap: 8 }}>
                    <span><span className="mono">{b.code}</span>{b.location && byLoc.length > 1 && <span className="faint"> @ {b.location}</span>}</span>
                    <span className="row" style={{ gap: 6 }}>
                      <span className={`badge exp-${st}`}>{st === "expired" ? "Expired" : st === "soon" ? "Expires soon" : st === "none" ? "No expiry" : "OK"}{b.expires_on ? ` · ${b.expires_on}` : ""}</span>
                      <strong className="num">{num(b.on_hand)}</strong>
                    </span>
                  </div>
                );
              })}
              <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>Sales, moves and corrections always take the batch that expires first.</p>
            </section>
          )}
          {!group && <>
          <section className="card card-pad stack">
            <h2 style={{ fontSize: 16 }}>Correct the stock</h2>
            <AdjustForm productId={p.id} onHand={byLoc[0]?.on_hand ?? p.on_hand} unit={p.unit} locations={byLoc} />
          </section>
          <section className="card card-pad stack" aria-label="Returns">
            <h2 style={{ fontSize: 16 }}>Customer return</h2>
            <ReturnForm productId={p.id} locations={byLoc} />
            {returns.length > 0 && (
              <ul className="plan-reasons">
                {returns.map((r, i) => (
                  <li key={i}>{r.qty} × {r.reason}{r.customer ? ` (${r.customer})` : ""} · {r.condition === "restock" ? "back in stock" : "damaged, not restocked"} · {when(r.created_at)}</li>
                ))}
              </ul>
            )}
          </section>
          </>}
          <section className="card card-pad stack">
            <h2 style={{ fontSize: 16 }}>Details</h2>
            <p className="faint">Margin {p.price_cents ? Math.round(((p.price_cents - p.cost_cents) / p.price_cents) * 100) : 0}% · cost {money(p.cost_cents)} · price {money(p.price_cents)}</p>
            <ProductForm product={p} suppliers={sups} categories={cats} />
          </section>
          <form action={archiveAction}>
            <input type="hidden" name="id" value={p.id} />
            <SubmitButton className="btn btn-ghost btn-danger btn-sm" pending="Archiving…"><Icon name="trash" size={14} /> Archive product</SubmitButton>
          </form>
        </div>
      </div>
    </>
  );
}
