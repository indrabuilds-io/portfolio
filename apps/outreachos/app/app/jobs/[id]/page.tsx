import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { RemoteBadge, SENIORITY, ago } from "@/components/bits.tsx";
import { DeleteJobButton } from "@/components/forms.tsx";
import { EligibilityBadge, EligibilityCard } from "@/components/eligibility.tsx";
import { auth } from "@/lib/auth.ts";
import { getJob, matchContext } from "@/lib/data.ts";
import { matchJob } from "@/lib/match.ts";
import { MatchCard, MatchChip } from "@/components/match.tsx";
import { ContactList, ReminderList, StageBadge } from "@/components/pipeline.tsx";
import { ContactForm, ReminderForm, StageForm } from "@/components/pipeline-forms.tsx";
import { jobHistory, listContacts, listReminders } from "@/lib/pipeline-data.ts";
import { STAGE_LABEL, isStage } from "@/lib/pipeline.ts";
import { getDrafts, getOffer, listReplies } from "@/lib/assist-data.ts";
import { ApplyTab, OfferTab, PrepTab, RepliesTab } from "@/components/job-tabs.tsx";
import { WarningBadge, WarningsCard } from "@/components/warnings.tsx";
import { freshness } from "@/lib/g15-rules.ts";
import { PostedForm } from "@/components/g15-forms.tsx";
import { listPractice, listRounds } from "@/lib/assist-data.ts";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> };
const TABS = [["", "Overview"], ["apply", "Apply"], ["replies", "Replies"], ["prep", "Interview prep"], ["offer", "Offer"]] as const;

export async function generateMetadata({ params }: Props) {
  const s = await auth.getSession();
  const j = s ? await getJob(s.workspaceId, (await params).id) : null;
  return { title: j ? `${j.title} · ${j.company}` : "Job" };
}

export default async function JobPage({ params, searchParams }: Props) {
  const s = await auth.requireSession();
  const j = await getJob(s.workspaceId, (await params).id);
  if (!j) notFound();
  const ctx = await matchContext(s.workspaceId);
  const m = matchJob({ job: j, ...ctx });
  const [history, reminders, contacts] = await Promise.all([
    jobHistory(s.workspaceId, j.id), listReminders(s.workspaceId, { jobId: j.id }), listContacts(s.workspaceId, { jobId: j.id }),
  ]);
  const stage = isStage(j.status) ? j.status : "saved";
  const wanted = (await searchParams).tab ?? "";
  const tab = TABS.some(([t]) => t === wanted) ? wanted : "";
  const [drafts, replies, offer] = await Promise.all([
    tab === "apply" || tab === "replies" ? getDrafts(s.workspaceId, j.id) : [], tab === "replies" ? listReplies(s.workspaceId, j.id) : [],
    tab === "offer" ? getOffer(s.workspaceId, j.id) : null,
  ]);
  const inAWeek = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
  const when = (d: Date) => new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(d));
  let host = "";
  try { host = j.source_url ? new URL(j.source_url).host : ""; } catch { host = ""; }
  return (
    <>
      <div className="row" style={{ gap: 12, marginBottom: 18, alignItems: "flex-start" }}>
        <Link href="/app" className="btn btn-ghost btn-icon" aria-label="Back to jobs"><Icon name="arrowLeft" /></Link>
        <div style={{ minWidth: 0, flex: 1 }}>
          <p className="faint">{j.company_id ? <Link href={`/app/companies/${j.company_id}`}>{j.company}</Link> : j.company}
            {" · "}{(() => { const fr = freshness(j.posted_on, new Date(j.created_at).toISOString().slice(0, 10), new Date().toISOString().slice(0, 10));
              return fr.known ? `posted ${fr.label}${fr.stale ? " (stale)" : ""}` : `posting date unknown · saved ${fr.label}`; })()}</p>
          <h1 className="page-title" style={{ fontSize: 26 }}>{j.title}</h1>
          <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: "wrap" }}>
            <StageBadge stage={stage} />
            <WarningBadge job={j} />
            <MatchChip m={m} />
            <EligibilityBadge job={j} />
            <RemoteBadge remote={j.remote} />
            {j.location && <span className="badge">{j.location}</span>}
            {j.salary && <span className="badge">{j.salary}</span>}
          </div>
        </div>
        <DeleteJobButton id={j.id} title={j.title} />
      </div>

      <nav className="tabs" aria-label="Job sections" style={{ marginBottom: 14 }}>
        {TABS.map(([t, label]) => (
          <Link key={t} href={t ? `/app/jobs/${j.id}?tab=${t}` : `/app/jobs/${j.id}`} aria-current={tab === t ? "true" : undefined}>{label}</Link>
        ))}
      </nav>
      <div className="job-grid">
        <div className="stack" style={{ gap: 16, minWidth: 0 }}>
        <WarningsCard job={j} />
        {tab === "apply" && <ApplyTab job={j} drafts={drafts} />}
        {tab === "replies" && <RepliesTab job={j} replies={replies} drafts={drafts} />}
        {tab === "prep" && <PrepTab job={j} m={m} rounds={await listRounds(s.workspaceId, j.id)} practice={await listPractice(s.workspaceId, j.id)} />}
        {tab === "offer" && <OfferTab job={j} offer={offer} />}
        {tab === "" && <>
        <MatchCard m={m} />
        <article className="card card-pad stack">
          <h2 style={{ fontSize: 16 }}>Posting</h2>
          {j.description ? <p className="posting">{j.description}</p> : <p className="muted">No description was saved for this job.</p>}
        </article>
        </>}
        </div>

        <aside className="stack" style={{ gap: 16 }}>
          <section className="card side-card" aria-label="Application">
            <div className="row between"><span className="label">Application</span><StageBadge stage={stage} /></div>
            <StageForm id={j.id} stage={stage} />
            {history.length > 0 && (
              <ol className="history" aria-label="Stage history">
                {history.map((h, i) => (
                  <li key={i}>
                    <strong>{h.from_stage ? `${STAGE_LABEL[h.from_stage as never] ?? h.from_stage} → ` : ""}{STAGE_LABEL[h.to_stage] ?? h.to_stage}</strong>
                    <span className="faint"> · {when(h.at)}</span>
                    {h.note && <span className="muted hist-note">{h.note}</span>}
                  </li>
                ))}
              </ol>
            )}
          </section>
          <section className="card side-card" aria-label="Reminders for this job">
            <span className="label">Reminders</span>
            <ReminderList items={reminders} />
            <ReminderForm jobId={j.id} defaultDue={inAWeek} />
          </section>
          <section className="card side-card" aria-label="People at this company">
            <span className="label">People</span>
            <ContactList items={contacts} />
            <details><summary className="btn btn-sm" style={{ display: "inline-flex" }}>Add a person</summary><div style={{ marginTop: 10 }}><ContactForm jobId={j.id} compact /></div></details>
          </section>
          <section className="card card-pad stack" aria-label="Posting date" style={{ gap: 8 }}>
            <h2 style={{ fontSize: 15, margin: 0 }}>Posting date</h2>
            <p className="faint" style={{ margin: 0, fontSize: 13 }}>Read from the post when it says so. Older than 30 days counts as stale.</p>
            <PostedForm id={j.id} value={j.posted_on} />
          </section>
          <EligibilityCard job={j} />
          <section className="card side-card" aria-label="Job facts">
            <dl className="facts">
              <dt>Level</dt><dd>{SENIORITY[j.seniority] ?? "Not stated"}</dd>
              <dt>Experience</dt><dd>{j.min_years === null ? "Not stated" : `${j.min_years}+ years`}</dd>
              <dt>Added</dt><dd>{ago(j.created_at)} · {j.source === "csv" ? "CSV import" : j.source === "manual" ? "typed in" : "pasted"}</dd>
              <dt>Source</dt>
              <dd>{j.source_url
                ? <a href={j.source_url} target="_blank" rel="noopener noreferrer nofollow" className="link-accent">{host} <Icon name="external" size={12} /></a>
                : "No link saved"}</dd>
            </dl>
            <p className="faint" style={{ fontSize: 12 }}>Read from the posting text. Check the original before applying.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
