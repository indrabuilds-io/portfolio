import Link from "next/link";
import { notFound } from "next/navigation";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { getDataset } from "@/lib/datasets.ts";
import { listHistory } from "@/lib/g11.ts";
import { HISTORY_LABEL } from "@/lib/g11-rules.ts";
import { restoreAction } from "../../../../actions.ts";

export const metadata = { title: "History" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ restored?: string }> };

/** G11: every change with its time and who made it. Any point can be restored (that is logged too). */
export default async function HistoryPage({ params, searchParams }: Props) {
  const s = await auth.requireSession();
  const d = await getDataset(s.workspaceId, (await params).id);
  if (!d) notFound();
  const [list, sp] = await Promise.all([listHistory(s.workspaceId, d.id), searchParams]);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  return (
    <>
      <div className="row" style={{ gap: 12, marginBottom: 6 }}>
        <Link href={`/app/d/${d.id}`} className="btn btn-ghost btn-icon" aria-label="Back to the dataset"><Icon name="arrowLeft" /></Link>
        <PageHead title="Processing history" sub={`${d.name} · newest first, times in UTC`} />
      </div>
      {sp.restored && <p className="badge badge-ok" role="status" style={{ marginBottom: 12 }}>Restored. The step list now matches that point.</p>}
      <div className="card">
        {list.length === 0 ? <Empty icon="clock" title="No history yet" sub="Changes made from now on are listed here." /> : (
          <div className="table-wrap">
            <table className="table" aria-label="History">
              <thead><tr><th>When (UTC)</th><th>What</th><th className="hide-sm">By</th><th className="num">Rows after</th><th className="num">Steps</th><th /></tr></thead>
              <tbody>
                {list.map((h, i) => {
                  const iso = new Date(h.created_at).toISOString();
                  const current = same(h.steps, d.steps);
                  return (
                    <tr key={h.id}>
                      <td className="mono" style={{ whiteSpace: "nowrap" }}><time dateTime={iso} title={iso}>{iso.slice(0, 10)} {iso.slice(11, 19)}</time></td>
                      <td><strong>{HISTORY_LABEL[h.kind] ?? h.kind}</strong>{h.detail && <div className="faint">{h.detail}</div>}</td>
                      <td className="hide-sm muted">{h.user_name}</td>
                      <td className="num">{h.rows_after.toLocaleString("en")}</td>
                      <td className="num">{h.steps.length}</td>
                      <td style={{ textAlign: "right" }}>
                        {current ? (i === 0 ? <span className="badge">Current</span> : <span className="faint">Same as now</span>) : (
                          <form action={restoreAction}>
                            <input type="hidden" name="id" value={d.id} />
                            <input type="hidden" name="entry" value={h.id} />
                            <button className="btn btn-sm" aria-label={`Restore to ${iso.slice(0, 19).replace("T", " ")}`}>Restore</button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="faint" style={{ fontSize: 12.5, marginTop: 10 }}>The original upload is never changed; restoring only changes the list of steps. The newest 200 entries are kept.</p>
    </>
  );
}
