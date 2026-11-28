import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { AddSourceForm, TermsForm } from "@/components/source-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { KINDS, listSources } from "@/lib/sources.ts";
import { deleteSourceAction } from "../../actions.ts";

export const metadata = { title: "Sources" };

export default async function Sources() {
  const s = await auth.requireSession();
  const sources = await listSources(s.workspaceId);
  const when = (d: Date) => new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(d));
  return (
    <>
      <PageHead title="Sources" sub="Where your jobs come from. Import feed files only from sources whose terms you have read." />
      <div className="job-grid">
        <section className="stack" aria-label="Your sources">
          {sources.length === 0 && <div className="card card-pad"><p className="muted" style={{ margin: 0 }}>No sources yet.</p></div>}
          {sources.map((src) => (
            <article key={src.id} className="card card-pad stack source" aria-label={`Source ${src.name}`}>
              <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
                <div style={{ minWidth: 0 }}>
                  <strong>{src.name}</strong>
                  <span className="faint" style={{ display: "block", fontSize: 13 }}>{KINDS[src.kind]} · {src.jobs} job{src.jobs === 1 ? "" : "s"}
                    {src.url && <> · <a href={src.url} target="_blank" rel="noopener noreferrer nofollow" className="link-accent">{new URL(src.url).host} <Icon name="external" size={11} /></a></>}</span>
                </div>
                {src.terms_checked
                  ? <span className="badge badge-ok"><Icon name="check" size={12} /> Terms checked</span>
                  : <span className="badge badge-warn"><Icon name="shield" size={12} /> Terms not checked</span>}
              </div>
              {src.terms_checked
                ? <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>“{src.terms_note}”{src.checked_at ? ` · checked ${when(src.checked_at)}` : ""}</p>
                : <p className="faint" style={{ margin: 0, fontSize: 13 }}>Feed import from this source is blocked until you check its terms. You can still paste single postings by hand.</p>}
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <TermsForm id={src.id} checked={src.terms_checked} note={src.terms_note} />
                <form action={deleteSourceAction}><input type="hidden" name="id" value={src.id} />
                  <button className="btn btn-ghost btn-danger btn-sm" aria-label={`Remove source ${src.name}`}><Icon name="trash" size={13} /> Remove</button></form>
              </div>
            </article>
          ))}
        </section>
        <aside className="stack" style={{ gap: 16 }}>
          <section className="card card-pad stack" aria-label="New source"><h2 style={{ fontSize: 16 }}>Add a source</h2><AddSourceForm /></section>
          <section className="card card-pad stack" style={{ fontSize: 13.5 }}>
            <h2 style={{ fontSize: 15 }}>Good sources</h2>
            <ul className="signals">
              <li>Company careers pages: copy one posting at a time.</li>
              <li>Job boards that offer an RSS feed or export for personal use.</li>
              <li>People you know: referrals and recruiter messages.</li>
            </ul>
            <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>If a site&apos;s terms forbid copying or automated access, add its jobs by hand only.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
