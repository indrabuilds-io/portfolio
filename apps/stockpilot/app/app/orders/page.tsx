import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { OrderStatus, money } from "@/components/bits.tsx";
import { NewOrderForm } from "@/components/forms.tsx";
import { listLocations } from "@/lib/locations.ts";
import { auth } from "@/lib/auth.ts";
import { listOrders, suppliers } from "@/lib/inventory.ts";

export const metadata = { title: "Orders" };

export default async function Orders({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const s = await auth.requireSession();
  const kind = (await searchParams).kind === "sales" ? "sales" : "purchase";
  const [orders, sups, locs] = await Promise.all([listOrders(s.workspaceId, kind), suppliers(s.workspaceId), listLocations(s.workspaceId)]);
  const date = (d: Date | string | null) => (d ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(d)) : "—");
  return (
    <>
      <PageHead title="Orders" sub={kind === "purchase" ? "Stock you buy from suppliers" : "Stock you sell and ship to customers"}>
        <nav className="tabs" aria-label="Order type">
          <Link href="/app/orders?kind=purchase" aria-current={kind === "purchase"}>Purchase orders</Link>
          <Link href="/app/orders?kind=sales" aria-current={kind === "sales"}>Sales orders</Link>
        </nav>
        <details className="pop">
          <summary className="btn btn-primary"><Icon name="plus" /> New {kind === "purchase" ? "purchase" : "sales"} order</summary>
          <div className="card card-pad pop-body" style={{ width: 320 }}><NewOrderForm kind={kind} suppliers={sups} locations={locs} /></div>
        </details>
      </PageHead>
      <div className="card">
        {orders.length === 0 ? (
          <Empty icon="file" title="No orders yet" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Order</th><th>{kind === "purchase" ? "Supplier" : "Customer"}</th><th className="hide-sm">Lines</th><th className="hide-sm">Total</th><th className="hide-sm">{kind === "purchase" ? "Expected" : "Created"}</th><th>Status</th></tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td><Link href={`/app/orders/${o.id}`} className="strong-link mono">{kind === "purchase" ? "PO" : "SO"}-{o.number}</Link></td>
                    <td>{kind === "purchase" ? o.supplier_name : o.customer}</td>
                    <td className="hide-sm muted">{o.lines}</td>
                    <td className="hide-sm num">{money(o.total_cents)}</td>
                    <td className="hide-sm muted">{kind === "purchase" ? date(o.expected_on) : date(o.created_at)}</td>
                    <td><OrderStatus kind={kind} status={o.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
