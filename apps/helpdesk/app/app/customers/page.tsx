import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ago, initials } from "@/components/badges.tsx";
import { auth } from "@/lib/auth.ts";
import { listCustomers } from "@/lib/customers.ts";

export const metadata = { title: "Customers" };

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await auth.requireSession();
  const q = ((await searchParams).q ?? "").trim();
  const rows = await listCustomers(s.workspaceId, q);
  return (
    <>
      <PageHead title="Customers" sub="Everyone who has contacted you, with their ticket history.">
        <form action="/app/customers" className="search-box" role="search">
          <Icon name="search" />
          <input className="input" type="search" name="q" defaultValue={q} placeholder="Name, email or company" aria-label="Search customers" />
        </form>
      </PageHead>
      <div className="card" style={{ overflow: "hidden" }}>
        {rows.length === 0 ? (
          <Empty icon="users" title={q ? "No customers match" : "No customers yet"} sub={q ? "Try another name or email." : "Customers appear here after their first ticket."} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Customer</th><th className="hide-sm">Company</th><th>Tickets</th><th className="hide-sm">Open</th><th className="hide-sm">Last contact</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/app/customers/${c.id}`} className="row" style={{ gap: 10 }}>
                        <span className="t-avatar" aria-hidden="true">{initials(c.name)}</span>
                        <span style={{ minWidth: 0 }}><strong>{c.name}</strong><br /><span className="faint">{c.email}</span></span>
                      </Link>
                    </td>
                    <td className="hide-sm muted">{c.company || "—"}</td>
                    <td>{c.tickets}</td>
                    <td className="hide-sm">{c.open > 0 ? <span className="badge badge-info">{c.open} open</span> : <span className="faint">—</span>}</td>
                    <td className="hide-sm faint">{c.last_at ? ago(c.last_at) : "—"}</td>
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
