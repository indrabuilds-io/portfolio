import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { getDataset } from "@/lib/datasets.ts";
import { buildReport } from "@/lib/report.ts";

export const metadata = { title: "Processing report" };

export default async function Report({ params }: { params: Promise<{ id: string }> }) {
  const s = await auth.requireSession();
  const d = await getDataset(s.workspaceId, (await params).id);
  if (!d) notFound();
  const r = buildReport(d);
  const parts = ["completeness", "validity", "uniqueness", "tidiness"] as const;
  return (
    <>
      <div className="row between" style={{ marginBottom: 18, gap: 12, flexWrap: "wrap" }}>
        <div className="row" style={{ gap: 12 }}>
          <Link href={`/app/d/${d.id}`} className="btn btn-ghost btn-icon" aria-label="Back to the dataset"><Icon name="arrowLeft" /></Link>
          <div>
            <p className="faint">{r.file}</p>
            <h1 className="page-title" style={{ fontSize: 24 }}>Processing report: {r.name}</h1>
          </div>
        </div>
        <a href={`/api/report/${d.id}`} className="btn"><Icon name="download" /> Download (Markdown)</a>
      </div>
      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <div className="card card-pad"><p className="faint">Quality score</p><strong className="stat">{r.before.score} → {r.after.score}</strong></div>
        <div className="card card-pad"><p className="faint">Rows</p><strong className="stat">{r.rowsIn.toLocaleString("en")} → {r.rowsOut.toLocaleString("en")}</strong></div>
        <div className="card card-pad"><p className="faint">Columns</p><strong className="stat">{r.colsIn} → {r.colsOut}</strong></div>
        <div className="card card-pad"><p className="faint">Rows failing checks</p><strong className="stat">{r.failing}</strong></div>
      </div>
      <div className="report-grid">
        <section className="card card-pad stack" aria-label="Steps">
          <h2 style={{ fontSize: 16 }}>Steps, in order</h2>
          {r.steps.length === 0 ? <p className="faint">No steps yet.</p> : (
            <ol className="recipe">
              {r.steps.map((x) => (
                <li key={x.n} className={x.error ? "err" : ""}>
                  <span className="step-no">{x.n}</span>
                  <div style={{ flex: 1 }}>{x.text}<div className="faint">{x.error ? `Could not run: ${x.error}` : x.changed === null ? "check" : `${x.changed.toLocaleString("en")} changed`}</div></div>
                </li>
              ))}
            </ol>
          )}
        </section>
        <div className="stack">
          <section className="card card-pad stack" aria-label="Quality before and after">
            <h2 style={{ fontSize: 16 }}>Quality</h2>
            <table className="table"><thead><tr><th>Part</th><th className="num">Before</th><th className="num">After</th></tr></thead>
              <tbody>{parts.map((k) => <tr key={k}><td style={{ textTransform: "capitalize" }}>{k}</td><td className="num">{r.before[k]}</td><td className="num"><strong>{r.after[k]}</strong></td></tr>)}</tbody>
            </table>
          </section>
          <section className="card card-pad stack" aria-label="Columns">
            <h2 style={{ fontSize: 16 }}>What each column holds</h2>
            <table className="table"><thead><tr><th>Column</th><th>Holds</th><th className="num">Empty</th></tr></thead>
              <tbody>{r.columns.map((c) => <tr key={c.column}><td><strong>{c.column}</strong></td><td>{c.meaning}{c.confidence !== "guess" && <span className="faint"> · {c.confidence}</span>}</td><td className="num">{c.empty}</td></tr>)}</tbody>
            </table>
          </section>
        </div>
      </div>
    </>
  );
}
