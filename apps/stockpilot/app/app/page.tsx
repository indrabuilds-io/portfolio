import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { StockBadge, money, num } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { dashboard, listProducts, statusOf, stockAlerts, stockable } from "@/lib/inventory.ts";
import { expiringBatches } from "@/lib/batches.ts";
import { RISK_LABEL, plan, riskRank } from "@/lib/planning.ts";
import { reorderAction } from "../actions.ts";
import { OnboardingSlot } from "@/components/onboarding-slot.tsx";
import { overview } from "@/lib/overview.ts";

export const metadata = { title: "Overview" };

const KIND_LABEL: Record<string, string> = { initial: "Opening count", receive: "Received", ship: "Shipped", adjust: "Adjusted", transfer: "Moved", return: "Returned" };

export default async function Overview() {
  const s = await auth.requireSession();
  const d = await dashboard(s.workspaceId);
  const today = new Date().toISOString().slice(0, 10);
  const [expiring, alerts, o] = await Promise.all([expiringBatches(s.workspaceId), stockAlerts(s.workspaceId), overview(s.workspaceId)]);
  const planned = (await listProducts(s.workspaceId)).filter(stockable).map((p) => ({ p, pl: plan(p, today) }))
    .filter((x) => ["out", "late", "order-now", "watch"].includes(x.pl.risk))
    .sort((a, b) => riskRank(a.pl.risk) - riskRank(b.pl.risk) || (a.pl.orderBy ?? "").localeCompare(b.pl.orderBy ?? ""));
  const fmtDay = (d: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(d));
  const max = Math.max(1, ...d.weeks.map((w) => Math.max(w.in_qty, w.out_qty)));
  return (
    <>
      <OnboardingSlot />
      <PageHead title="Overview" sub={`${d.products} products · ${d.poOpen} purchase orders on the way · ${d.soOpen} sales orders to ship`}>
        <Link href="/app/products" className="btn"><Icon name="tag" /> Products</Link>
        <a href="/api/export" className="btn"><Icon name="download" /> Export CSV</a>
      </PageHead>

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <div className="card stat"><div className="stat-label">Stock value (cost)</div><div className="stat-value">{money(d.value)}</div><p className="faint">{money(d.retail)} at sale price</p></div>
        <div className="card stat tone-warn"><div className="stat-label">Low stock</div><div className="stat-value">{d.low.length}</div><p className="faint">at or below reorder point</p></div>
        <div className="card stat tone-bad"><div className="stat-label">Out of stock</div><div className="stat-value">{d.out.length}</div><p className="faint">cannot be sold now</p></div>
        <div className="card stat"><div className="stat-label">Open orders</div><div className="stat-value">{d.poOpen + d.soOpen}</div><p className="faint">{d.poOpen} in · {d.soOpen} out</p></div>
      </div>

      <div className="grid cols-2 sp-cards">
        <section className="card" aria-labelledby="sp-sup-h">
          <div className="row between"><h2 id="sp-sup-h" className="sp-h">On the way</h2><Link href="/app/suppliers" className="sp-more">All suppliers</Link></div>
          {o.suppliers.length === 0 ? <p className="sp-empty faint">No purchase orders open.</p> : (
            <ul className="sp-list">{o.suppliers.map((x) => (
              <li key={x.id}>
                <span className="sp-main"><strong>{x.name}</strong><span className="faint">{x.open} order{x.open === 1 ? "" : "s"}{x.next_on ? ` · next ${fmtDay(x.next_on)}` : ""}</span></span>
                {x.late > 0 ? <span className="badge badge-bad">{x.late} late</span> : <span className="badge badge-ok">On time</span>}
              </li>
            ))}</ul>
          )}
        </section>
        <section className="card" aria-labelledby="sp-cnt-h">
          <div className="row between"><h2 id="sp-cnt-h" className="sp-h">Stock counts</h2><Link href="/app/counts" className="sp-more">All counts</Link></div>
          {!o.lastCount ? <p className="sp-empty faint">No counts yet. Count a shelf to check the numbers.</p> : (
            <div className="sp-count">
              <div className={`sp-big ${o.lastCount.off ? "sp-warn" : "sp-ok"}`}>{o.lastCount.off}</div>
              <span className="sp-main"><strong>{o.lastCount.off === 0 ? "Everything matched" : `product${o.lastCount.off === 1 ? "" : "s"} did not match`}</strong>
                <span className="faint">Count #{o.lastCount.number} · {o.lastCount.place} · {o.lastCount.status === "open" ? "in progress" : "applied"}{o.lastCount.net ? ` · net ${o.lastCount.net > 0 ? "+" : ""}${o.lastCount.net} units` : ""}{o.openCounts ? ` · ${o.openCounts} open` : ""}</span></span>
            </div>
          )}
        </section>
      </div>

      <div className="grid split">
        <section className="card">
          <div className="row between" style={{ padding: "16px 18px", flexWrap: "wrap" }}>
            <div>
              <h2 style={{ fontSize: 16 }}>Order planning</h2>
              <p className="faint">From the last 30 days of sales and each supplier&apos;s delivery time</p>
            </div>
            {planned.some((x) => x.p.supplier_id && ["out", "late", "order-now"].includes(x.pl.risk) && x.pl.suggestQty > 0) && (
              <form action={reorderAction}>
                <SubmitButton className="btn btn-primary btn-sm" pending="Drafting…"><Icon name="bolt" size={14} /> Draft reorders</SubmitButton>
              </form>
            )}
          </div>
          {planned.length === 0 ? (
            <p className="faint" style={{ padding: "0 18px 18px" }}>Nothing needs ordering in the next two weeks.</p>
          ) : (
            <div className="table-wrap">
              <table className="table plan-table">
                <thead><tr><th>Product</th><th>On hand</th><th>Order by</th><th className="hide-sm">Suggested</th><th /></tr></thead>
                <tbody>
                  {planned.map(({ p, pl }) => (
                    <tr key={p.id} title={pl.reasons.join(" ")}>
                      <td><Link href={`/app/products/${p.id}`} className="strong-link">{p.name}</Link><div className="faint">{p.supplier_name ?? "No supplier"}{p.lead_days !== null ? ` · ${p.lead_days} days` : ""}</div></td>
                      <td><StockBadge status={statusOf(p)} onHand={p.on_hand} />{p.incoming > 0 && <span className="faint"> +{p.incoming}</span>}</td>
                      <td>{pl.orderBy ? <span className={pl.risk === "late" ? "late-text" : ""}>{fmtDay(pl.orderBy)}</span> : "—"}</td>
                      <td className="hide-sm num">{pl.suggestQty || "—"}</td>
                      <td style={{ textAlign: "right" }}><span className={`badge risk-${pl.risk}`}>{RISK_LABEL[pl.risk]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="stack">
          {(alerts.length > 0 || expiring.length > 0) && (
            <section className="card card-pad stack" aria-label="Alerts" style={{ gap: 10 }}>
              <h2 style={{ fontSize: 16 }}>Worth a look</h2>
              {expiring.map((b) => (
                <div key={b.code} className="alert-row">
                  <span className={`badge exp-${b.expires_on < today ? "expired" : "soon"}`}>{b.expires_on < today ? "Expired" : "Expires soon"}</span>
                  <span><Link href={`/app/products/${b.product_id}`} className="strong-link">{b.name}</Link> <span className="faint">· lot {b.code}, {b.on_hand} left, {b.expires_on}</span></span>
                </div>
              ))}
              {alerts.map((a, i) => (
                <div key={i} className="alert-row">
                  <span className={`badge ${a.level === "high" ? "badge-bad" : "badge-warn"}`}>{a.level === "high" ? "Unusual" : "Check"}</span>
                  <span><Link href={`/app/products/${a.product_id}`} className="strong-link">{a.name}</Link> <span className="faint">· {a.text}</span></span>
                </div>
              ))}
            </section>
          )}
          <section className="card card-pad stack">
            <div className="row between">
              <h2 style={{ fontSize: 16 }}>Units in and out per week</h2>
              <div className="legend"><span><i style={{ background: "var(--ok)" }} />In</span><span><i style={{ background: "var(--accent)" }} />Out</span></div>
            </div>
            <div className="bars" role="img" aria-label="Units received and shipped per week">
              {d.weeks.map((w) => (
                <div key={String(w.week)} className="bar-pair" title={`Week of ${new Date(w.week).toDateString()}: ${w.in_qty} in, ${w.out_qty} out`}>
                  <span className="in" style={{ height: `${(w.in_qty / max) * 100}%` }} />
                  <span className="out" style={{ height: `${(w.out_qty / max) * 100}%` }} />
                </div>
              ))}
            </div>
          </section>
          <section className="card card-pad stack" style={{ gap: 10 }}>
            <h2 style={{ fontSize: 16 }}>Latest stock changes</h2>
            {d.recent.map((m, i) => (
              <div key={i} className="row between" style={{ fontSize: 14 }}>
                <span style={{ minWidth: 0 }}>
                  <Link href={`/app/products/${m.product_id}`} className="strong-link">{m.name}</Link>
                  <span className="faint"> · {KIND_LABEL[m.kind]}{m.reason ? `: ${m.reason}` : ""}</span>
                </span>
                <span className={`qty ${m.qty > 0 ? "plus" : "minus"}`}>{m.qty > 0 ? "+" : ""}{num(m.qty)}</span>
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
