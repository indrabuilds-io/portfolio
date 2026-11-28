import { PageHead } from "@p10/core/ui/shell.tsx";
import { SupplierForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { supplierStats } from "@/lib/inventory.ts";

export const metadata = { title: "Suppliers" };

export default async function Suppliers() {
  const s = await auth.requireSession();
  const list = await supplierStats(s.workspaceId);
  return (
    <>
      <PageHead title="Suppliers" sub="Who you buy from and how long delivery takes." />
      <div className="grid split">
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Supplier</th><th>Promised</th><th>Actual</th><th>On time</th><th className="hide-sm">Products</th><th className="hide-sm">Open</th></tr></thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.id}>
                    <td><strong>{x.name}</strong><div className="faint" style={{ fontSize: 12.5, maxWidth: 360 }}>{x.perf.summary}</div></td>
                    <td className="muted">{x.lead_days} days</td>
                    <td className={x.perf.avgDays !== null && x.perf.avgDays > x.lead_days + 1 ? "late-text" : "muted"}>{x.perf.avgDays === null ? "—" : `${x.perf.avgDays} days`}</td>
                    <td>{x.perf.onTimePct === null ? "—" : <span className={`badge ${x.perf.onTimePct >= 80 ? "badge-ok" : x.perf.onTimePct >= 50 ? "badge-warn" : "badge-bad"}`}>{x.perf.onTimePct}%</span>}</td>
                    <td className="hide-sm">{x.products}</td>
                    <td className="hide-sm">{x.open_orders ? <span className="badge badge-info">{x.open_orders}</span> : <span className="faint">0</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <section className="card card-pad stack" style={{ alignSelf: "start" }}>
          <h2 style={{ fontSize: 16 }}>New supplier</h2>
          <SupplierForm />
        </section>
      </div>
    </>
  );
}
