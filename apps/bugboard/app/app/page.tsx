import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { Avatar, LabelChip, PriorityBadge, RefTag, RegressionBadge, SeverityBadge, StatusBadge, ago } from "@/components/bits.tsx";
import { SEVERITIES, SEVERITY_LABEL } from "@/lib/meta.ts";
import { auth } from "@/lib/auth.ts";
import { VIEWS, isView, listBugs, listProjects, viewCounts, type View } from "@/lib/bugs.ts";
import { PRIORITIES, PRIORITY_LABEL } from "@/lib/flow.ts";
import { OnboardingSlot } from "@/components/onboarding-slot.tsx";
import { listViews } from "@p10/core/views.ts";
import { queryOf } from "@p10/core/views-rules.ts";
import { SavedViews } from "@p10/core/ui/saved-views.tsx";
import { BulkBar, BulkCheck } from "@p10/core/ui/bulk.tsx";
import { removeViewAction, saveViewAction } from "../account-actions.ts";
import { bulkBugsAction } from "../actions.ts";
import { overview } from "@/lib/overview.ts";

export const metadata = { title: "Bugs" };

type SP = Promise<Record<string, string | undefined>>;

export default async function Bugs({ searchParams }: { searchParams: SP }) {
  const s = await auth.requireSession();
  const sp = await searchParams;
  const view: View = isView(sp.view) ? sp.view : "open";
  const f = { view, q: (sp.q ?? "").trim(), priority: sp.priority ?? "", project: sp.project ?? "", sort: sp.sort ?? "",
    severity: sp.severity ?? "", label: sp.label ?? "", regression: sp.regression ?? "" };
  const [bugs, counts, projects] = await Promise.all([listBugs(s.workspaceId, s.userId, f), viewCounts(s.workspaceId, s.userId), listProjects(s.workspaceId)]);
  const href = (patch: Partial<typeof f>) => {
    const p = new URLSearchParams({ ...f, ...patch });
    for (const [k, v] of [...p]) if (!v || (k === "view" && v === "open")) p.delete(k);
    return p.size ? `/app?${p}` : "/app";
  };
  const filtered = f.q || f.priority || f.project || f.severity || f.label || f.regression;
  // U5 strip: only on the plain "Open" list, so searching and filtering stay focused.
  const o = !filtered && view === "open" ? await overview(s.workspaceId) : null;
  const flowMax = o ? Math.max(1, o.flow.reported, o.flow.resolved) : 1;

  return (
    <>
      <OnboardingSlot />
      <PageHead title={VIEWS[view]} sub={`${counts.open} open · ${counts.critical} critical · ${counts.verify} waiting for a check`}>
        <form action="/app" className="search-box" role="search">
          <Icon name="search" />
          <input className="input" type="search" name="q" defaultValue={f.q} placeholder="Search bugs or jump to WEB-12" aria-label="Search bugs" />
          {view !== "open" && <input type="hidden" name="view" value={view} />}
          {f.priority && <input type="hidden" name="priority" value={f.priority} />}
          {f.project && <input type="hidden" name="project" value={f.project} />}
        </form>
        <Link href="/app/new" className="btn btn-primary"><Icon name="plus" /> Report bug</Link>
      </PageHead>
      {o && (
        <section className="bb-today" aria-label="At a glance">
          <div className="grid cols-4">
            <div className="card stat"><div className="stat-label">Open</div><div className="stat-value">{counts.open}</div></div>
            <div className="card stat"><div className="stat-label">Critical</div><div className={`stat-value ${counts.critical ? "bb-bad" : ""}`}>{counts.critical}</div></div>
            <div className="card stat"><div className="stat-label">Unassigned</div><div className="stat-value">{counts.unassigned}</div></div>
            <div className="card stat"><div className="stat-label">Waiting to verify</div><div className="stat-value">{counts.verify}</div></div>
          </div>
          <div className="grid cols-3 bb-cards">
            <div className="card">
              <h2 className="bb-h">Next releases</h2>
              {o.releases.length === 0 ? <p className="bb-empty faint">No upcoming release.</p> : (
                <ul className="bb-list">{o.releases.map((r) => (
                  <li key={`${r.key}${r.version}`}><strong>{r.key} {r.version}</strong>
                    <span className="faint">{r.fixed} fixed{r.regressions ? ` · ${r.regressions} regression${r.regressions === 1 ? "" : "s"}` : ""}</span></li>
                ))}</ul>
              )}
            </div>
            <div className="card">
              <h2 className="bb-h">Reproduction</h2>
              <ul className="bb-list">
                <li><strong>{o.repro.noSteps}</strong><span className="faint">open bug{o.repro.noSteps === 1 ? "" : "s"} without steps</span></li>
                <li><strong>{o.repro.withLogs}</strong><span className="faint">with console or network logs</span></li>
              </ul>
            </div>
            <div className="card">
              <h2 className="bb-h">Last 14 days</h2>
              <div className="bb-flow">
                <div><span className="faint">Reported</span><div className="bb-bar"><span style={{ width: `${(o.flow.reported / flowMax) * 100}%` }} /></div><strong>{o.flow.reported}</strong></div>
                <div><span className="faint">Resolved</span><div className="bb-bar ok"><span style={{ width: `${(o.flow.resolved / flowMax) * 100}%` }} /></div><strong>{o.flow.resolved}</strong></div>
              </div>
            </div>
          </div>
        </section>
      )}
      <SavedViews path="/app" current={queryOf(sp)} views={await listViews(auth.app, s, "/app")} save={saveViewAction} remove={removeViewAction} />

      <div className="inbox">
        <nav className="views" aria-label="Views">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link key={v} href={href({ view: v })} className="view-link" aria-current={v === view}>
              <span>{VIEWS[v]}</span>
              <span className="n">{counts[v]}</span>
            </Link>
          ))}
        </nav>

        <div className="stack" style={{ gap: 12 }}>
          <form action="/app" className="filters" aria-label="Filters">
            {view !== "open" && <input type="hidden" name="view" value={view} />}
            {f.q && <input type="hidden" name="q" value={f.q} />}
            <select className="select" name="project" defaultValue={f.project} aria-label="Filter by project">
              <option value="">All projects</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select className="select" name="priority" defaultValue={f.priority} aria-label="Filter by priority">
              <option value="">Any priority</option>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
            <select className="select" name="severity" defaultValue={f.severity} aria-label="Filter by severity">
              <option value="">Any severity</option>
              {SEVERITIES.map((x) => <option key={x} value={x}>{SEVERITY_LABEL[x]}</option>)}
            </select>
            <label className="row faint" style={{ gap: 5, fontSize: 13.5 }}>
              <input type="checkbox" name="regression" value="1" defaultChecked={f.regression === "1"} /> Regressions only
            </label>
            {f.label && <input type="hidden" name="label" value={f.label} />}
            <select className="select" name="sort" defaultValue={f.sort} aria-label="Sort bugs">
              <option value="">Priority first</option>
              <option value="updated">Recently updated</option>
              <option value="newest">Newest</option>
            </select>
            <button className="btn">Apply</button>
            {filtered && <Link href={href({ q: "", priority: "", project: "", severity: "", label: "", regression: "" })} className="btn btn-ghost"><Icon name="x" size={14} /> Clear</Link>}
          </form>

          <p className="muted">
            {bugs.length} bug{bugs.length === 1 ? "" : "s"}
            {f.q && <> matching <strong>“{f.q}”</strong></>}
            {f.label && <> with the label <LabelChip label={f.label} /></>}
          </p>

          <div className="card" style={{ overflow: "hidden" }}>
            {bugs.length === 0 ? (
              filtered ? (
                <Empty icon="search" title="No bugs match" sub="Try another word, a bug number like WEB-3, or clear the filters." />
              ) : (
                <Empty icon="check" title="Nothing here" sub="No bugs in this view. Nice work." />
              )
            ) : (
              <>
              <BulkBar id="bulk-bugs" noun={["bug", "bugs"]} action={bulkBugsAction}
                ops={[{ value: "assign_me", label: "Assign to me" }, { value: "high", label: "Priority: high" }, { value: "low", label: "Priority: low" }]} />
              {bugs.map((b) => (
                <div key={b.id} className="bulk-row"><BulkCheck form="bulk-bugs" id={b.id} label={`${b.key}-${b.number} ${b.title}`} /><Link href={`/app/b/${b.key}-${b.number}`} className="b-row" aria-label={`${b.key}-${b.number} ${b.title}`}>
                  <PriorityBadge priority={b.priority} />
                  <div style={{ minWidth: 0, display: "grid", gap: 5 }}>
                    <div className="row" style={{ gap: 8, minWidth: 0 }}>
                      <RefTag k={b.key} n={b.number} color={b.color} />
                      <span className="b-title">{b.title}</span>
                    </div>
                    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      <StatusBadge status={b.status} resolution={b.resolution} />
                      <SeverityBadge severity={b.severity} />
                      {b.regression && <RegressionBadge />}
                      {b.labels.map((l) => <LabelChip key={l} label={l} />)}
                      {b.from_form && <span className="badge"><Icon name="external" size={11} /> Public form</span>}
                      <span className="faint">by {b.reporter_name} · {ago(b.updated_at)}</span>
                    </div>
                  </div>
                  <div className="b-meta">
                    {b.thumb_id && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="b-thumb" src={`/api/files/${b.thumb_id}?inline=1`} alt="" loading="lazy" />
                    )}
                    <span className="row faint hide-sm" style={{ gap: 10 }}>
                      {b.files > 0 && <span className="row" style={{ gap: 3 }}><Icon name="file" size={13} />{b.files}</span>}
                      {b.comments > 0 && <span className="row" style={{ gap: 3 }}><Icon name="chat" size={13} />{b.comments}</span>}
                    </span>
                    <Avatar name={b.assignee_name} />
                  </div>
                </Link></div>
              ))}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
