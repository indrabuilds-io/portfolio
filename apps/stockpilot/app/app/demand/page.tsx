import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { DemandBars, TrendBadge } from "@/components/demand.tsx";
import { num } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { demandTrends } from "@/lib/g10.ts";
import { TREND_LABEL, TREND_WEEKS, type Trend } from "@/lib/g10-rules.ts";

export const metadata = { title: "Demand" };

const ORDER: Trend[] = ["rising", "falling", "new", "steady", "no-sales"];

/** G10 demand trend: 12 weeks of units shipped per product (variants added into their product). */
export default async function Demand({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await auth.requireSession();
  const want = (await searchParams).trend as Trend | undefined;
  const all = (await demandTrends(s.workspaceId)).sort((a, b) => ORDER.indexOf(a.trend) - ORDER.indexOf(b.trend) || b.last4 - a.last4);
  const list = want && ORDER.includes(want) ? all.filter((x) => x.trend === want) : all;
  const count = (t: Trend) => all.filter((x) => x.trend === t).length;
  return (
    <>
      <PageHead title="Demand" sub={`Units shipped per week, last ${TREND_WEEKS} weeks. The last 4 full weeks are compared with the 4 before.`} />
      <nav className="tabs" aria-label="Filter by trend" style={{ marginBottom: 14 }}>
        <Link href="/app/demand" aria-current={!want}>All</Link>
        {ORDER.map((t) => <Link key={t} href={`/app/demand?trend=${t}`} aria-current={want === t}>{TREND_LABEL[t]} ({count(t)})</Link>)}
      </nav>
      <div className="card">
        {list.length === 0 ? <Empty icon="tag" title="No products with this trend" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Product</th><th className="hide-sm" style={{ width: "34%" }}>Weekly units</th><th className="num">Last 4 wk</th><th className="num hide-sm">4 wk before</th><th>Trend</th></tr></thead>
              <tbody>
                {list.map(({ p, series, trend, change, last4, prev4 }) => (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/app/products/${p.id}`} className="strong-link">{p.name}</Link>
                      <div className="faint"><span className="mono">{p.sku}</span>{p.variant_count > 0 && ` · ${p.variant_count} variants`}</div>
                    </td>
                    <td className="hide-sm"><DemandBars series={series} height={34} width={240} label={p.name} /></td>
                    <td className="num">{num(last4)}</td>
                    <td className="num hide-sm">{num(prev4)}</td>
                    <td><TrendBadge trend={trend} change={change} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="faint" style={{ fontSize: 12.5, marginTop: 10 }}>A change of 20% or more counts as rising or falling. This week so far is shown paler and not compared.</p>
    </>
  );
}
