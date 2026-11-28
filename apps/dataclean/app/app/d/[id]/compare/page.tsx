import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { getDataset, listDatasets } from "@/lib/datasets.ts";
import { normName, schemaDiff, type ColumnChange } from "@/lib/g11-rules.ts";

export const metadata = { title: "Compare uploads" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ with?: string }> };

const KIND: Record<ColumnChange["kind"], [string, string]> = {
  removed: ["Removed", "badge-bad"], renamed: ["Probably renamed", "badge-warn"], type: ["Type changed", "badge-warn"], added: ["Added", "badge-accent"], same: ["Same", ""],
};

/**
 * G11 schema change between two uploads, compared as uploaded (the original files, before any cleaning).
 * Defaults to the most recent other dataset with a similar name (next month's file).
 */
export default async function ComparePage({ params, searchParams }: Props) {
  const s = await auth.requireSession();
  const d = await getDataset(s.workspaceId, (await params).id);
  if (!d) notFound();
  const sp = await searchParams;
  const others = (await listDatasets(s.workspaceId)).filter((x) => x.id !== d.id);
  const stem = (n: string) => normName(n).replace(/\d+/g, "");
  const pick = others.find((x) => x.id === sp.with) ?? others.find((x) => stem(x.name) === stem(d.name)) ?? others[0];
  const other = pick ? await getDataset(s.workspaceId, pick.id) : null;
  // Older one first, so "added" means "new in the later upload".
  const [older, newer] = other && new Date(other.created_at) > new Date(d.created_at) ? [d, other] : [other, d];
  const diff = older && newer ? schemaDiff(older, newer) : null;

  return (
    <>
      <div className="row" style={{ gap: 12, marginBottom: 6 }}>
        <Link href={`/app/d/${d.id}`} className="btn btn-ghost btn-icon" aria-label="Back to the dataset"><Icon name="arrowLeft" /></Link>
        <PageHead title="Compare two uploads" sub="What changed in the file's columns between an older and a newer upload (as uploaded, before cleaning)." />
      </div>
      {others.length === 0 ? <p className="faint">Upload another file (for example next month&apos;s export) to compare.</p> : (
        <form className="row" style={{ gap: 6, marginBottom: 14, flexWrap: "wrap" }} action={`/app/d/${d.id}/compare`}>
          <label className="faint" htmlFor="with">Compare {d.name} with</label>
          <select id="with" className="select" name="with" defaultValue={pick?.id} style={{ width: "auto" }}>
            {others.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.row_count.toLocaleString("en")} rows)</option>)}
          </select>
          <button className="btn">Compare</button>
        </form>
      )}
      {diff && older && newer && (
        <div className="grid split">
          <section className="card" aria-label="Column changes">
            <div className="card-pad" style={{ paddingBottom: 0 }}>
              <p className="faint" style={{ margin: 0 }}>Older: <strong>{older.name}</strong> · {new Date(older.created_at).toISOString().slice(0, 16).replace("T", " ")} UTC</p>
              <p className="faint" style={{ margin: 0 }}>Newer: <strong>{newer.name}</strong> · {new Date(newer.created_at).toISOString().slice(0, 16).replace("T", " ")} UTC</p>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Column</th><th>Change</th><th className="hide-sm">Type</th></tr></thead>
                <tbody>
                  {diff.changes.map((c, i) => (
                    <tr key={i}>
                      <td>{c.kind === "renamed" ? <>{c.was} → <strong>{c.now}</strong></> : <strong>{c.name}</strong>}</td>
                      <td><span className={`badge ${KIND[c.kind][1]}`}>{KIND[c.kind][0]}</span></td>
                      <td className="hide-sm muted">{c.kind === "type" ? `${c.was} → ${c.now}` : c.type}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card card-pad stack" aria-label="Summary">
            <h2 style={{ fontSize: 16 }}>Summary</h2>
            <p style={{ margin: 0 }}>{diff.summary}</p>
            <p className="faint" style={{ margin: 0 }}>Rows: {diff.rows.was.toLocaleString("en")} → {diff.rows.now.toLocaleString("en")}{diff.reordered && " · columns are in a different order"}</p>
            <Link href={`/app/d/${newer.id}/map?targets=${encodeURIComponent(older.headers.join(", "))}`} className="btn">
              Map the newer file to the older columns
            </Link>
            <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>Then use the older file&apos;s saved recipe on it: steps whose columns now exist will apply.</p>
          </section>
        </div>
      )}
    </>
  );
}
