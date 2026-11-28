import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { RemoteBadge, ago } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { listJobs, matchContext } from "@/lib/data.ts";
import { matchJob } from "@/lib/match.ts";
import { MatchChip } from "@/components/match.tsx";
import { StageBadge } from "@/components/pipeline.tsx";
import { WarningBadge } from "@/components/warnings.tsx";
import { isStage } from "@/lib/pipeline.ts";
import { EligibilityBadge, effectiveEligibility } from "@/components/eligibility.tsx";
import { OnboardingSlot } from "@/components/onboarding-slot.tsx";
import { listViews } from "@p10/core/views.ts";
import { queryOf } from "@p10/core/views-rules.ts";
import { SavedViews } from "@p10/core/ui/saved-views.tsx";
import { BulkBar, BulkCheck } from "@p10/core/ui/bulk.tsx";
import { removeViewAction, saveViewAction } from "../account-actions.ts";
import { bulkJobsAction } from "../actions.ts";
import { CURRENCIES, STALE_DAYS, freshness, passes, readFilters } from "@/lib/g15-rules.ts";
import { overview } from "@/lib/overview.ts";

const day = (d: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export const metadata = { title: "Jobs" };

const FILTERS = [["", "All"], ["remote", "Remote"], ["hybrid", "Hybrid"], ["onsite", "On-site"], ["unknown", "Not stated"]] as const;

const ELIG = [["", "Any"], ["open", "Open to India"], ["unknown", "Not stated"], ["restricted", "Restricted"]] as const;

export default async function Jobs({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await auth.requireSession();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const remote = sp.remote ?? "";
  const elig = ELIG.some(([v]) => v === sp.elig) ? sp.elig! : "";
  const sort = sp.sort === "match" ? "match" : "";
  const [all, ctx] = await Promise.all([listJobs(s.workspaceId, { q, remote }), matchContext(s.workspaceId)]);
  const scored = all.map((j) => ({ j, m: matchJob({ job: j, ...ctx }) }));
  const today = new Date().toISOString().slice(0, 10);
  const f = readFilters(sp);
  const more = [f.maxYears, f.salaryMin, f.location, f.role, f.within, f.hideStale].filter((x) => x !== undefined).length;
  const filtered = scored.filter(({ j }) => {
    if (!passes({ ...j, created_at: new Date(j.created_at).toISOString() }, f, today)) return false;
    if (!elig) return true;
    const e = effectiveEligibility(j);
    return elig === "open" ? e.open : elig === "unknown" ? e.key === "unknown" : !e.open && e.key !== "unknown";
  });
  if (sort === "match") filtered.sort((a, b) => b.m.score - a.m.score);
  const jobs = filtered.map((x) => x.j);
  const matchOf = new Map(filtered.map((x) => [x.j.id, x.m]));
  const keepMore = Object.fromEntries(["years", "salary", "cur", "loc", "role", "within", "fresh"].filter((k) => sp[k]).map((k) => [k, sp[k]!]));
  // "Today" strip (U5): only on the plain list, so searching and filtering stay focused.
  const plain = !q && !remote && !elig && more === 0;
  const o = plain ? await overview(s.workspaceId, today) : null;
  const openToIndia = scored.filter(({ j }) => effectiveEligibility(j).open).length;
  const gaps = new Map<string, number>();
  for (const { j, m } of scored) if (effectiveEligibility(j).open) for (const r of m.missing) gaps.set(r.skill, (gaps.get(r.skill) ?? 0) + 1);
  const topGaps = [...gaps].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const href = (r: string, el = elig, so = sort) => {
    const p = new URLSearchParams({ ...(q && { q }), ...(r && { remote: r }), ...(el && { elig: el }), ...(so && { sort: so }), ...keepMore });
    return p.size ? `/app?${p}` : "/app";
  };
  return (
    <>
      <OnboardingSlot />
      <PageHead title="Jobs" sub={`${jobs.length} saved job${jobs.length === 1 ? "" : "s"}${q || remote || elig ? " match" : ""}`}>
        <form action="/app" className="search-box" role="search">
          <Icon name="search" />
          <input className="input" type="search" name="q" defaultValue={q} placeholder="Title, company, location or skill" aria-label="Search jobs" />
          {remote && <input type="hidden" name="remote" value={remote} />}
          {elig && <input type="hidden" name="elig" value={elig} />}
          {sort && <input type="hidden" name="sort" value={sort} />}
        </form>
        <Link href="/app/jobs/new" className="btn btn-primary"><Icon name="plus" size={16} /> Add jobs</Link>
      </PageHead>
      {o && all.length > 0 && (
        <section className="oo-today" aria-label="Today">
          <div className="grid cols-4">
            <div className="card stat"><div className="stat-label">Open to India</div><div className="stat-value">{openToIndia}</div></div>
            <div className="card stat"><div className="stat-label">In progress</div><div className="stat-value">{o.active}</div></div>
            <div className="card stat"><div className="stat-label">Follow-ups due</div><div className={`stat-value ${o.dueCount ? "oo-due" : ""}`}>{o.dueCount}</div></div>
            <div className="card stat"><div className="stat-label">Next interviews</div><div className="stat-value">{o.interviews.length}</div></div>
          </div>
          <div className="grid cols-3 oo-cards">
            <div className="card">
              <h2 className="oo-h">Follow up</h2>
              {o.followUps.length === 0 ? <p className="oo-empty"><Icon name="check" size={15} /> Nothing due.</p> : (
                <ul className="oo-list">{o.followUps.map((r) => (
                  <li key={r.id}><span className="oo-main"><strong>{r.text}</strong><span className="faint">{r.company ?? "General"} · {r.due <= today ? "due now" : day(r.due)}</span></span></li>
                ))}</ul>
              )}
              <Link href="/app/pipeline" className="oo-more">Open the pipeline <Icon name="arrowRight" size={13} /></Link>
            </div>
            <div className="card">
              <h2 className="oo-h">Interviews</h2>
              {o.interviews.length === 0 ? <p className="oo-empty faint">None scheduled.</p> : (
                <ul className="oo-list">{o.interviews.map((r) => (
                  <li key={r.id}><span className="oo-main"><strong>{r.name}</strong><span className="faint">{r.company} · {day(r.on_day)}</span></span></li>
                ))}</ul>
              )}
            </div>
            <div className="card">
              <h2 className="oo-h">Skills to grow</h2>
              {topGaps.length === 0 ? <p className="oo-empty"><Icon name="check" size={15} /> No gaps in open jobs.</p> : (
                <div className="oo-gaps">{topGaps.map(([skill, n]) => <span key={skill} className="chip">{skill} <span className="faint">· {n} job{n === 1 ? "" : "s"}</span></span>)}</div>
              )}
              <p className="faint oo-note">Asked for in jobs open to India, not in your skills yet.</p>
            </div>
          </div>
        </section>
      )}
      <SavedViews path="/app" current={queryOf(sp)} views={await listViews(auth.app, s, "/app")} save={saveViewAction} remove={removeViewAction} />
      <details className="more-filters" open={more > 0}>
        <summary className="btn btn-sm">More filters{more ? ` (${more})` : ""}</summary>
        <form action="/app" className="card card-pad more-form" aria-label="More filters">
          {q && <input type="hidden" name="q" value={q} />}
          {remote && <input type="hidden" name="remote" value={remote} />}
          {elig && <input type="hidden" name="elig" value={elig} />}
          {sort && <input type="hidden" name="sort" value={sort} />}
          <label className="field"><span className="label">Asks for at most</span><span className="row" style={{ gap: 6 }}><input className="input" type="number" name="years" min={0} max={40} defaultValue={f.maxYears} aria-label="Most years of experience asked" style={{ width: 80 }} /> years</span></label>
          <label className="field"><span className="label">Salary at least (per year)</span><span className="row" style={{ gap: 6 }}>
            <select className="select" name="cur" defaultValue={f.currency} aria-label="Salary currency" style={{ width: "auto" }}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
            <input className="input" type="number" name="salary" min={0} step={1000} defaultValue={f.salaryMin} aria-label="Minimum yearly salary" style={{ width: 130 }} /></span></label>
          <label className="field"><span className="label">Location contains</span><input className="input" name="loc" defaultValue={f.location} maxLength={60} placeholder="e.g. India, EU, APAC" /></label>
          <label className="field"><span className="label">Role words</span><input className="input" name="role" defaultValue={f.role} maxLength={60} placeholder="e.g. frontend senior" /></label>
          <label className="field"><span className="label">Posted within</span>
            <select className="select" name="within" defaultValue={f.within ?? ""} aria-label="Posted within">
              <option value="">Any time</option><option value="3">3 days</option><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option>
            </select></label>
          <label className="row" style={{ gap: 6, alignSelf: "end" }}><input type="checkbox" name="fresh" value="1" defaultChecked={f.hideStale} /> Hide stale (older than {STALE_DAYS} days)</label>
          <div className="row" style={{ gap: 8, alignSelf: "end" }}>
            <button className="btn btn-primary btn-sm">Apply filters</button>
            {more > 0 && <Link href={`/app?${new URLSearchParams({ ...(q && { q }), ...(remote && { remote }), ...(elig && { elig }), ...(sort && { sort }) })}`} className="btn btn-ghost btn-sm">Clear</Link>}
          </div>
          <p className="faint" style={{ margin: 0, fontSize: 12.5, gridColumn: "1 / -1" }}>Jobs that do not state years stay in. A salary filter only keeps jobs whose salary is stated in that currency: nothing is converted.</p>
        </form>
      </details>
      <div className="row" style={{ gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
        <nav className="tabs" aria-label="Eligibility">
          {ELIG.map(([v, label]) => <Link key={v} href={href(remote, v)} aria-current={elig === v ? "true" : undefined}>{label}</Link>)}
        </nav>
        <nav className="tabs" aria-label="Work type">
          {FILTERS.map(([v, label]) => <Link key={v} href={href(v)} aria-current={remote === v ? "true" : undefined}>{label}</Link>)}
        </nav>
        <nav className="tabs" aria-label="Sort" style={{ marginLeft: "auto" }}>
          <Link href={href(remote, elig, "")} aria-current={!sort ? "true" : undefined}>Newest</Link>
          <Link href={href(remote, elig, "match")} aria-current={sort ? "true" : undefined}>Best match</Link>
        </nav>
      </div>
      {jobs.length === 0 ? (
        <div className="card">
          <Empty icon="briefcase" title={q || remote || elig ? "No jobs match" : "No jobs saved yet"} sub={q || remote || elig ? "Try other words or another filter." : "Paste a job posting or import a CSV to start."}>
            {!q && !remote && !elig && <Link href="/app/jobs/new" className="btn btn-primary"><Icon name="plus" size={16} /> Add your first job</Link>}
          </Empty>
        </div>
      ) : (
        <div className="card" style={{ overflow: "hidden" }}>
          <BulkBar id="bulk-jobs" noun={["job", "jobs"]} action={bulkJobsAction}
            ops={[{ value: "saved", label: "Save to pipeline" }, { value: "applied", label: "Mark as applied" }, { value: "rejected", label: "Mark as rejected" }]} />
          {jobs.map((j) => (
            <div key={j.id} className="bulk-row"><BulkCheck form="bulk-jobs" id={j.id} label={`${j.title} at ${j.company}`} /><Link href={`/app/jobs/${j.id}`} className="job-row">
              <span className="job-logo" aria-hidden="true">{j.company.slice(0, 1).toUpperCase()}</span>
              <span style={{ minWidth: 0 }}>
                <strong className="job-title">{j.title}</strong>
                <span className="faint job-sub">{j.company}{j.location ? ` · ${j.location}` : ""}{j.salary ? ` · ${j.salary}` : ""}</span>
                <span className="chips">
                  {j.skills.slice(0, 6).map((k) => <span key={k} className="chip">{k}</span>)}
                  {j.skills.length > 6 && <span className="faint" style={{ fontSize: 12 }}>+{j.skills.length - 6}</span>}
                </span>
              </span>
              <span className="job-meta">
                {isStage(j.status) && j.status !== "saved" && <StageBadge stage={j.status} />}
                <WarningBadge job={j} />
                <MatchChip m={matchOf.get(j.id)!} />
                <EligibilityBadge job={j} />
                <RemoteBadge remote={j.remote} />
                {(() => {
                  const fr = freshness(j.posted_on, new Date(j.created_at).toISOString().slice(0, 10), today);
                  return fr.stale ? <span className="badge badge-warn" title={fr.known ? "Posted more than 30 days ago" : "Saved more than 30 days ago; the post gave no date"}>Stale · {fr.days}d</span>
                    : <span className="faint">{fr.known ? `Posted ${fr.label}` : `Added ${ago(j.created_at)}`}</span>;
                })()}
              </span>
            </Link></div>
          ))}
        </div>
      )}
    </>
  );
}
