import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { PriorityBadge, StatusBadge, ago, initials } from "@/components/badges.tsx";
import { CustomerForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { getCustomer } from "@/lib/customers.ts";

export const metadata = { title: "Customer" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await auth.requireSession();
  const found = await getCustomer(s.workspaceId, (await params).id);
  if (!found) notFound();
  const { customer: c, tickets, avgFirstMin } = found;
  const open = tickets.filter((t) => t.status === "open" || t.status === "pending").length;
  return (
    <>
      <div className="row" style={{ gap: 12, marginBottom: 18 }}>
        <Link href="/app/customers" className="btn btn-ghost btn-icon" aria-label="Back to customers"><Icon name="arrowLeft" /></Link>
        <span className="t-avatar" style={{ width: 48, height: 48, fontSize: 16 }}>{initials(c.name)}</span>
        <div>
          <h1 className="page-title" style={{ fontSize: 24 }}>{c.name}</h1>
          <p className="faint">{c.email}{c.company && ` · ${c.company}`} · customer since {new Date(c.created_at).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}</p>
        </div>
      </div>
      <div className="grid cols-3" style={{ marginBottom: 16 }}>
        <div className="card stat"><div className="stat-label">Tickets</div><div className="stat-value">{tickets.length}</div></div>
        <div className="card stat"><div className="stat-label">Open now</div><div className="stat-value">{open}</div></div>
        <div className="card stat"><div className="stat-label">Average first reply</div>
          <div className="stat-value">{avgFirstMin === null ? "—" : avgFirstMin < 60 ? `${avgFirstMin} min` : `${(avgFirstMin / 60).toFixed(1)} h`}</div></div>
      </div>
      <div className="ticket">
        <section className="card" style={{ overflow: "hidden" }} aria-label="Ticket history">
          <div className="card-pad" style={{ paddingBottom: 6 }}><h2 style={{ fontSize: 16 }}>Ticket history</h2></div>
          {tickets.map((t) => (
            <Link key={t.number} href={`/app/t/${t.number}`} className="t-row" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
              <div style={{ minWidth: 0, display: "grid", gap: 4 }}>
                <div className="row" style={{ gap: 8, minWidth: 0 }}><span className="faint mono">#{t.number}</span><span className="t-subject">{t.subject}</span></div>
                <div className="row" style={{ gap: 6 }}><StatusBadge status={t.status as never} /><PriorityBadge priority={t.priority as never} /></div>
              </div>
              <span className="faint">{ago(t.created_at)}</span>
            </Link>
          ))}
        </section>
        <aside className="card side-card" aria-label="Profile">
          <h2 style={{ fontSize: 15 }}>Profile</h2>
          <CustomerForm c={c} />
        </aside>
      </div>
    </>
  );
}
