import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { OrderStatus, money, num } from "@/components/bits.tsx";
import { AdvanceButtons, LineForm, QtyEdit } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { LotForm } from "@/components/count-forms.tsx";
import { getOrder, listProducts, stockable } from "@/lib/inventory.ts";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const s = await auth.getSession();
  const f = s ? await getOrder(s.workspaceId, (await params).id) : null;
  return { title: f ? `${f.order.kind === "purchase" ? "PO" : "SO"}-${f.order.number}` : "Order" };
}

export default async function OrderPage({ params }: Props) {
  const s = await auth.requireSession();
  const found = await getOrder(s.workspaceId, (await params).id);
  if (!found) notFound();
  const { order: o, lines } = found;
  const products = (await listProducts(s.workspaceId)).filter(stockable);
  const isPO = o.kind === "purchase";
  const editable = o.status === "draft" || (o.status === "open" && !isPO);
  const total = lines.reduce((a, l) => a + l.qty * l.unit_cents, 0);
  const actions: { to: string; label: string; primary?: boolean; danger?: boolean }[] = [];
  if (o.status === "draft") actions.push({ to: "open", label: isPO ? "Mark as sent to supplier" : "Confirm order", primary: true });
  if (o.status === "open") actions.push({ to: "done", label: isPO ? "Receive into stock" : "Ship and take from stock", primary: true });
  if (o.status === "draft" || o.status === "open") actions.push({ to: "cancelled", label: "Cancel order", danger: true });

  return (
    <>
      <div className="row between" style={{ marginBottom: 18, flexWrap: "wrap", gap: 12 }}>
        <div className="row" style={{ gap: 12 }}>
          <Link href={`/app/orders?kind=${o.kind}`} className="btn btn-ghost btn-icon" aria-label="All orders"><Icon name="arrowLeft" /></Link>
          <div>
            <p className="faint">{isPO ? `Purchase order · ${o.supplier_name}` : `Sales order · ${o.customer}`}{o.location_name ? ` · ${isPO ? "to" : "from"} ${o.location_name}` : ""}</p>
            <h1 className="page-title mono" style={{ fontSize: 26 }}>{isPO ? "PO" : "SO"}-{o.number}</h1>
          </div>
        </div>
        <OrderStatus kind={o.kind} status={o.status} />
      </div>

      <div className="grid split">
        <section className="card">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Product</th><th>Qty</th><th className="hide-sm">In stock</th><th className="hide-sm">Unit</th><th style={{ textAlign: "right" }}>Line total</th></tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <strong>{l.name}</strong><div className="faint mono">{l.sku}</div>
                      {isPO && (o.status === "open" || o.status === "draft") && <LotForm orderId={o.id} productId={l.product_id} code={l.batch_code} expires={l.expires_on} name={l.name} />}
                      {isPO && o.status === "done" && l.batch_code && <div className="faint">Lot <span className="mono">{l.batch_code}</span>{l.expires_on ? ` · expires ${l.expires_on}` : ""}</div>}
                    </td>
                    <td>{editable ? <QtyEdit orderId={o.id} productId={l.product_id} qty={l.qty} name={l.name} /> : num(l.qty)}</td>
                    <td className={`hide-sm num ${!isPO && o.status !== "done" && l.on_hand < l.qty ? "short" : "muted"}`}>{num(l.on_hand)}</td>
                    <td className="hide-sm muted">{money(l.unit_cents)}</td>
                    <td className="num" style={{ textAlign: "right" }}>{money(l.qty * l.unit_cents)}</td>
                  </tr>
                ))}
                {lines.length === 0 && <tr><td colSpan={5} className="faint">No products yet.</td></tr>}
              </tbody>
              <tfoot><tr><td colSpan={4}><strong>Total</strong></td><td className="num" style={{ textAlign: "right" }}><strong>{money(total)}</strong></td></tr></tfoot>
            </table>
          </div>
          {editable && (
            <div style={{ padding: 16, borderTop: "1px solid var(--line)" }}>
              <LineForm orderId={o.id} products={products.map((p) => ({ id: p.id, label: `${p.name} (${p.on_hand} in stock)` }))} />
            </div>
          )}
        </section>
        <aside className="stack">
          <section className="card card-pad stack">
            <h2 style={{ fontSize: 16 }}>Next step</h2>
            <ol className="flow">
              {(isPO ? ["Draft", "Sent to supplier", "Received"] : ["Draft", "Confirmed", "Shipped"]).map((label, i) => {
                const reached = o.status === "cancelled" ? false : i <= ["draft", "open", "done"].indexOf(o.status);
                return <li key={label} className={reached ? "on" : ""}>{label}</li>;
              })}
            </ol>
            {actions.length ? <AdvanceButtons orderId={o.id} actions={actions} /> : <p className="faint">This order is finished.</p>}
            {!isPO && o.status === "open" && <p className="faint">Shipping checks stock first. If anything is short, nothing is taken.</p>}
          </section>
        </aside>
      </div>
    </>
  );
}
