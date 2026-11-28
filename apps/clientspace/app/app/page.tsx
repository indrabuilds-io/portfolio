import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ago, initials } from "@/components/bits.tsx";
import { NewClientForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { dashboard, listClients } from "@/lib/portal.ts";
import { OnboardingSlot } from "@/components/onboarding-slot.tsx";
import { overview } from "@/lib/overview.ts";

const day = (d: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export const metadata = { title: "Clients" };

export default async function Clients() {
  const s = await auth.requireSession();
  const [clients, k] = await Promise.all([listClients(s.workspaceId), dashboard(s.workspaceId)]);
  const o = await overview(s.workspaceId, clients.map((c) => c.id));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <OnboardingSlot />
      <PageHead title="Clients" sub="One private portal per client.">
        <details className="pop">
          <summary className="btn btn-primary"><Icon name="plus" /> New client</summary>
          <div className="card card-pad pop-body" style={{ width: 340 }}><NewClientForm /></div>
        </details>
      </PageHead>

      <div className="grid cols-4" style={{ marginBottom: 18 }}>
        {[
          ["Clients", k.clients, ""],
          ["Waiting for client", k.pending, "info"],
          ["Changes requested", k.changes, k.changes ? "warn" : ""],
          ["Approved (30 days)", k.approved_month, "ok"],
        ].map(([label, value, tone]) => (
          <div key={label as string} className={`card stat tone-${tone}`}>
            <div className="stat-label">{label}</div>
            <div className="stat-value">{value}</div>
          </div>
        ))}
      </div>

      {clients.length > 0 && (
        <div className="grid cols-2 cs-overview">
          <section className="card" aria-labelledby="cs-next-h">
            <h2 id="cs-next-h" className="cs-h">Coming up</h2>
            {o.milestones.length === 0 ? <p className="cs-empty"><Icon name="check" size={15} /> No open milestones.</p> : (
              <ul className="cs-list">{o.milestones.map((m) => (
                <li key={m.id}><span className="cs-main"><strong>{m.title}</strong><span className="faint">{m.client}</span></span>
                  {m.due && <span className={`badge ${m.due < today ? "badge-bad" : "badge"}`}>{m.due < today ? "Late · " : ""}{day(m.due)}</span>}</li>
              ))}</ul>
            )}
          </section>
          <section className="card" aria-labelledby="cs-files-h">
            <h2 id="cs-files-h" className="cs-h">Recent files</h2>
            {o.files.length === 0 ? <p className="cs-empty faint">No files yet.</p> : (
              <ul className="cs-list">{o.files.map((f) => (
                <li key={f.id}><span className="cs-file" aria-hidden="true"><Icon name="file" size={15} /></span>
                  <span className="cs-main"><strong>{f.name}</strong><span className="faint">{f.client} · {f.from_client ? "from the client" : "shared by you"} · {ago(f.created_at)}</span></span></li>
              ))}</ul>
            )}
          </section>
        </div>
      )}

      <div className="grid cols-3">
        {clients.map((c) => (
          <Link key={c.id} href={`/app/c/${c.id}`} className="card client-card lift">
            <div className="row" style={{ gap: 12 }}>
              <span className="client-logo" style={{ background: c.color }}>{initials(c.name)}</span>
              <div style={{ minWidth: 0 }}>
                <h2 style={{ fontSize: 17 }}>{c.name}</h2>
                <p className="faint">{c.contact_name}</p>
              </div>
            </div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              {c.pending > 0 && <span className="badge badge-info">{c.pending} waiting</span>}
              {c.changes > 0 && <span className="badge badge-warn">{c.changes} changes requested</span>}
              {c.pending === 0 && c.changes === 0 && <span className="badge badge-ok"><Icon name="check" size={12} /> All approved</span>}
              <span className="badge">{c.files} file{c.files === 1 ? "" : "s"}</span>
            </div>
            {(() => {
              const pr = o.progress.get(c.id);
              return pr && pr.total > 0 ? (
                <div className="cs-progress" aria-label={`${pr.done} of ${pr.total} milestones done`}>
                  <div className="progress"><span style={{ width: `${(pr.done / pr.total) * 100}%` }} /></div>
                  <span className="faint">{pr.done}/{pr.total}</span>
                </div>
              ) : null;
            })()}
            <p className="faint">{c.last_activity ? `Active ${ago(c.last_activity)}` : "No activity yet"}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
