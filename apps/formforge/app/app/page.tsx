import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { StatusBadge, ago, rate } from "@/components/bits.tsx";
import { auth } from "@/lib/auth.ts";
import { listForms, totals } from "@/lib/forms.ts";
import { TEMPLATES } from "@/lib/templates.ts";
import { createFormAction } from "../actions.ts";
import { DescribeForm } from "@/components/describe.tsx";
import { aiAvailable } from "@p10/core/ai.ts";
import { OnboardingSlot } from "@/components/onboarding-slot.tsx";
import { overview } from "@/lib/overview.ts";
import { R_LABEL, type RStatus } from "@/lib/g14b-rules.ts";

export const metadata = { title: "Forms" };

export default async function Forms() {
  const s = await auth.requireSession();
  const [forms, k, o] = await Promise.all([listForms(s.workspaceId), totals(s.workspaceId), overview(s.workspaceId, s.userId)]);
  const max = Math.max(1, ...o.trend.map((d) => d.n));
  return (
    <>
      <OnboardingSlot />
      <PageHead title="Forms" sub="Build. Share one link. Collect answers.">
        <details className="pop">
          <summary className="btn btn-primary"><Icon name="plus" /> New form</summary>
          <div className="card pop-body pop-col">
          <form action={createFormAction} className="templates" aria-label="Start from">
            <p className="label">Start from</p>
            <button name="template" value="blank" className="tpl"><Icon name="plus" size={16} /><span><strong>Blank form</strong><small>One question to start</small></span></button>
            {TEMPLATES.map((t) => (
              <button key={t.key} name="template" value={t.key} className="tpl">
                <Icon name="list" size={16} /><span><strong>{t.title}</strong><small>{t.fields.length} questions</small></span>
              </button>
            ))}
          </form>
          <div className="pop-describe"><DescribeForm ai={aiAvailable()} /></div>
          </div>
        </details>
      </PageHead>

      <div className="grid cols-4" style={{ marginBottom: 18 }}>
        <div className="card stat"><div className="stat-label">Live forms</div><div className="stat-value">{k.live}</div></div>
        <div className="card stat"><div className="stat-label">Answers (all time)</div><div className="stat-value">{k.submissions}</div></div>
        <div className="card stat tone-ok"><div className="stat-label">Answers this week</div><div className="stat-value">{k.week}</div></div>
        <div className="card stat"><div className="stat-label">Completion rate</div><div className="stat-value">{rate(k.submissions, k.views)}</div></div>
      </div>

      {forms.length > 0 && (
        <div className="grid cols-3 ff-overview">
          <section className="card" aria-labelledby="ff-wait-h">
            <h2 id="ff-wait-h" className="ff-h">Waiting for approval {o.waitingTotal > 0 && <span className="nav-count">{o.waitingTotal}</span>}</h2>
            {o.waiting.length === 0 ? <p className="ff-allgood"><Icon name="check" size={16} /> Nothing waiting.</p> : (
              <ul className="ff-list">
                {o.waiting.map((w) => (
                  <li key={`${w.form_id}-${w.number}`}>
                    <span className="ff-li-main"><strong>#{w.number} · {w.title}</strong><span className="faint">{w.mine ? "Assigned to you" : "Needs a decision"} · {ago(w.created_at)}</span></span>
                    <Link href={`/app/f/${w.form_id}/r/${w.number}`} className="btn btn-sm" aria-label={`Decide on response ${w.number}`}>Decide</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card" aria-labelledby="ff-latest-h">
            <h2 id="ff-latest-h" className="ff-h">Latest answers</h2>
            {o.latest.length === 0 ? <p className="ff-allgood faint">No answers yet.</p> : (
              <ul className="ff-list">
                {o.latest.map((r) => (
                  <li key={`${r.form_id}-${r.number}`}>
                    <span className="ff-li-main"><strong>#{r.number} · {r.title}</strong><span className="faint">{ago(r.created_at)}</span></span>
                    <span className={`badge rs-${r.status}`}>{R_LABEL[r.status as RStatus] ?? r.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card ff-trend" aria-labelledby="ff-trend-h">
            <h2 id="ff-trend-h" className="ff-h">Answers · 14 days</h2>
            <div className="ff-bars" role="img" aria-label={`Answers per day for 14 days: ${o.trend.map((d) => d.n).join(", ")}`}>
              {o.trend.map((d) => <span key={d.day} title={`${d.day}: ${d.n}`} style={{ height: `${Math.max(4, (d.n / max) * 100)}%` }} className={d.n ? "" : "zero"} />)}
            </div>
            <p className="faint ff-trend-note">{o.trend.reduce((a, d) => a + d.n, 0)} answers in 14 days</p>
          </section>
        </div>
      )}

      {forms.length === 0 ? (
        <div className="card"><Empty icon="list" title="No forms yet" sub="Create your first form from a template or start blank." /></div>
      ) : (
        <div className="grid cols-3">
          {forms.map((f) => (
            <Link key={f.id} href={`/app/f/${f.id}`} className="card form-card lift" aria-label={f.title}>
              <div className="row between">
                <StatusBadge status={f.status} />
                <span className="faint">{f.questions} questions</span>
              </div>
              <h2 className="form-card-title">{f.title}</h2>
              <div className="form-card-nums">
                <div><strong>{f.submissions}</strong><span>answers</span></div>
                <div><strong>{f.week}</strong><span>this week</span></div>
                <div><strong>{rate(f.submissions, f.views)}</strong><span>completion</span></div>
              </div>
              <p className="faint">{f.last_at ? `Last answer ${ago(f.last_at)}` : `Edited ${ago(f.updated_at)}`}</p>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
