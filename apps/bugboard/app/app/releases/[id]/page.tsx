import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { RegressionBadge, SeverityBadge, StatusBadge } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { releaseDetail } from "@/lib/releases.ts";
import type { Resolution, Status } from "@/lib/flow.ts";
import { markReleasedAction } from "../../../actions.ts";

export const metadata = { title: "Release" };

type B = { ref: string; title: string; severity: "blocker" | "major" | "minor" | "trivial"; status: string; resolution: string | null; regression: boolean };
function List({ bugs, empty }: { bugs: B[]; empty: string }) {
  if (!bugs.length) return <p className="faint">{empty}</p>;
  return (
    <ul className="rel-list">
      {bugs.map((b) => (
        <li key={b.ref}>
          <Link href={`/app/b/${b.ref}`} className="strong-link mono">{b.ref}</Link>
          <span style={{ flex: 1, minWidth: 0 }} className="ellipsis">{b.title}</span>
          <SeverityBadge severity={b.severity} />
          {b.regression && <RegressionBadge />}
          <StatusBadge status={b.status as Status} resolution={b.resolution as Resolution | null} />
        </li>
      ))}
    </ul>
  );
}

export default async function ReleasePage({ params }: { params: Promise<{ id: string }> }) {
  const s = await auth.requireSession();
  const d = await releaseDetail(s.workspaceId, (await params).id);
  if (!d) notFound();
  const { release: r, notes } = d;
  const released = !!r.released_on && r.released_on <= new Date().toISOString().slice(0, 10);
  return (
    <>
      <div className="row between" style={{ marginBottom: 18, gap: 12, flexWrap: "wrap" }}>
        <div className="row" style={{ gap: 12 }}>
          <Link href="/app/releases" className="btn btn-ghost btn-icon" aria-label="All releases"><Icon name="arrowLeft" /></Link>
          <div><p className="faint">{r.project_name}</p><h1 className="page-title">{r.key} {r.version}</h1></div>
          {released ? <span className="badge badge-ok">Released {r.released_on}</span> : <span className="badge badge-info">Upcoming</span>}
        </div>
        {!released && (
          <form action={markReleasedAction}><input type="hidden" name="id" value={r.id} /><SubmitButton className="btn">Mark released today</SubmitButton></form>
        )}
      </div>
      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <div className="card stat"><div className="stat-label">Fixes</div><div className="stat-value">{notes.fixed.length}</div><p className="faint">{notes.verified} checked</p></div>
        <div className="card stat"><div className="stat-label">Found in it</div><div className="stat-value">{notes.found.length}</div><p className="faint">{notes.stillOpen} still open</p></div>
        <div className={`card stat ${notes.regressions ? "tone-bad" : ""}`}><div className="stat-label">Regressions</div><div className="stat-value">{notes.regressions}</div></div>
        <div className="card stat"><div className="stat-label">Not checked yet</div><div className="stat-value">{notes.fixed.length - notes.verified}</div><p className="faint">fixes waiting for a check</p></div>
      </div>
      <div className="grid cols-2">
        <section className="card card-pad stack" aria-label="Fixed in this release">
          <h2 style={{ fontSize: 16 }}>Fixed in this release</h2>
          <List bugs={notes.fixed} empty="No fixes planned for this release yet." />
        </section>
        <section className="card card-pad stack" aria-label="Found in this release">
          <h2 style={{ fontSize: 16 }}>Found in this release</h2>
          <List bugs={notes.found} empty="No bugs found in this release." />
        </section>
      </div>
    </>
  );
}
