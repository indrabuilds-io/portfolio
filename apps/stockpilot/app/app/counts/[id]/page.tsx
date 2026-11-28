import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { money, num } from "@/components/bits.tsx";
import { CountSheet } from "@/components/count-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { getCount } from "@/lib/counts.ts";

export const metadata = { title: "Stock count" };

const KIND: Record<string, string> = { initial: "Opening count", receive: "Received", ship: "Shipped", adjust: "Adjusted", transfer: "Moved", return: "Returned" };
const when = (d: Date) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(d));

export default async function CountPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await auth.requireSession();
  const c = await getCount(s.workspaceId, (await params).id);
  if (!c) notFound();
  const open = c.count.status === "open";
  return (
    <>
      <div className="row" style={{ gap: 12, marginBottom: 18 }}>
        <Link href="/app/counts" className="btn btn-ghost btn-icon" aria-label="All counts"><Icon name="arrowLeft" /></Link>
        <div>
          <p className="faint">{c.count.location} · started by {c.count.user_name}</p>
          <h1 className="page-title" style={{ fontSize: 24 }}>Stock count #{c.count.number}</h1>
        </div>
        <span className={`badge ${open ? "" : "badge-ok"}`} style={{ marginLeft: "auto" }}>{open ? "In progress" : "Applied"}</span>
      </div>
      <div className="grid split">
        <CountSheet countId={c.count.id} lines={c.lines} open={open} />
        <aside className="stack">
          <section className="card card-pad stack" aria-label="Differences">
            <h2 style={{ fontSize: 16 }}>Differences</h2>
            <p className="faint" style={{ margin: 0 }}>{c.counted} counted · {c.matching} match · {c.missing} missing · {c.extra} extra · {money(c.net_value_cents)} net</p>
            {c.movedSince > 0 && open && <p className="badge badge-warn" style={{ justifySelf: "start" }}>{c.movedSince} stock changes happened here after the count started. Count again if they affect these items.</p>}
            {c.diffs.length === 0 ? <p className="muted" style={{ margin: 0 }}>{c.counted ? "Everything counted matches the records." : "Enter counts to compare."}</p> : c.diffs.map((d) => (
              <details key={d.product_id} className="diff" open={c.diffs.length <= 3}>
                <summary>
                  <strong>{d.name}</strong>
                  <span className={`qty ${d.diff > 0 ? "plus" : "minus"}`}>{d.diff > 0 ? "+" : ""}{num(d.diff)}</span>
                  <span className="faint">{money(d.value_cents)}</span>
                </summary>
                <p className="faint" style={{ margin: "4px 0" }}>Counted {d.counted}, records say {d.ledger}. Recent changes here since {when(c.since)}:</p>
                <ul className="diff-moves">
                  {c.moves.filter((m) => m.product_id === d.product_id).slice(0, 6).map((m, i) => (
                    <li key={i}>{when(m.created_at)} · {KIND[m.kind] ?? m.kind}{m.reason ? `: ${m.reason}` : ""} <span className={`qty ${m.qty > 0 ? "plus" : "minus"}`}>{m.qty > 0 ? "+" : ""}{m.qty}</span></li>
                  ))}
                  {!c.moves.some((m) => m.product_id === d.product_id) && <li className="faint">No changes recorded: likely a counting error or an unrecorded loss.</li>}
                </ul>
              </details>
            ))}
          </section>
        </aside>
      </div>
    </>
  );
}
