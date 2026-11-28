import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { UploadBox } from "@/components/client.tsx";
import { auth } from "@/lib/auth.ts";
import { listDatasets } from "@/lib/datasets.ts";
import { overview } from "@/lib/overview.ts";
import { OnboardingSlot } from "@/components/onboarding-slot.tsx";

export const metadata = { title: "Datasets" };

const ago = (d: Date) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
const tone = (n: number) => (n >= 90 ? "ok" : n >= 75 ? "warn" : "bad");

/** DataClean home (U5): quality at a glance, what needs attention, recent work, then every dataset. Short labels only. */
export default async function Datasets() {
  const s = await auth.requireSession();
  const [list, o] = await Promise.all([listDatasets(s.workspaceId), overview(s.workspaceId)]);
  const byId = new Map(o.items.map((i) => [i.id, i]));
  return (
    <>
      <OnboardingSlot />
      <PageHead title="Datasets" sub="Upload. Fix. Download clean." />
      <UploadBox />

      {list.length > 0 && (
        <>
          <div className="grid cols-4 dc-stats" aria-label="At a glance" role="group">
            <div className="card stat"><div className="stat-label">Datasets</div><div className="stat-value">{list.length}</div></div>
            <div className="card stat"><div className="stat-label">Average quality</div><div className={`stat-value q-${tone(o.avg)}`}>{o.avg}<span className="stat-of">/100</span></div></div>
            <div className="card stat"><div className="stat-label">Rows to fix</div><div className="stat-value">{o.issues.toLocaleString("en")}</div></div>
            <div className="card stat"><div className="stat-label">Downloads · 7 days</div><div className="stat-value">{o.downloads}</div></div>
          </div>

          <div className="grid cols-2 dc-overview">
            <section className="card" aria-labelledby="att-h">
              <h2 id="att-h" className="dc-h">Needs attention</h2>
              {o.attention.length === 0 ? (
                <p className="dc-allgood"><Icon name="check" size={16} /> Every dataset looks clean.</p>
              ) : (
                <ul className="dc-list">
                  {o.attention.map((a) => (
                    <li key={a.id}>
                      <span className={`q-pill q-${tone(a.score)}`}>{a.score}</span>
                      <span className="dc-li-main"><strong>{a.name}</strong>
                        <span className="faint">{[a.duplicates && `${a.duplicates} duplicate${a.duplicates === 1 ? "" : "s"}`, a.invalid && `${a.invalid} invalid`, !a.steps && "not cleaned yet"].filter(Boolean).join(" · ") || "can be tidier"}</span>
                      </span>
                      <Link href={`/app/d/${a.id}`} className="btn btn-sm">Review</Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="card" aria-labelledby="rec-h">
              <h2 id="rec-h" className="dc-h">Recent activity</h2>
              {o.history.length === 0 ? <p className="dc-allgood faint">Nothing yet.</p> : (
                <ul className="dc-list">
                  {o.history.map((h, i) => (
                    <li key={i}>
                      <span className="dc-dot" aria-hidden="true" />
                      <span className="dc-li-main"><strong>{h.label}</strong><span className="faint">{h.name}</span></span>
                      <span className="faint nowrap">{ago(h.at)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {o.recipes > 0 && <p className="dc-foot faint"><Icon name="list" size={13} /> {o.recipes} saved recipe{o.recipes === 1 ? "" : "s"} ready to reuse</p>}
            </section>
          </div>
        </>
      )}

      <h2 className="group-title" style={{ margin: "28px 0 12px" }}>Your datasets</h2>
      {list.length === 0 ? (
        <div className="card"><Empty icon="file" title="No datasets yet" sub="Upload a CSV or Excel file to start." /></div>
      ) : (
        <div className="grid cols-3">
          {list.map((d) => {
            const q = byId.get(d.id);
            return (
              <Link key={d.id} href={`/app/d/${d.id}`} className="card ds-card lift">
                <span className={`ds-icon ${/\.xlsx$/i.test(d.file_name) ? "xls" : "csv"}`}>{/\.xlsx$/i.test(d.file_name) ? "XLSX" : "CSV"}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h3 style={{ fontSize: 16 }}>{d.name}</h3>
                  <p className="faint">{d.row_count.toLocaleString("en")} rows · {d.col_count} columns · {ago(d.updated_at)}</p>
                  <p style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {q && <span className={`q-pill q-${tone(q.score)}`} title="Data quality score">{q.score}{q.before !== q.score && <span className="q-was"> from {q.before}</span>}</span>}
                    {d.step_count ? <span className="badge badge-accent"><Icon name="check" size={12} /> {d.step_count} step{d.step_count > 1 ? "s" : ""}</span> : <span className="badge">Not cleaned yet</span>}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
