import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { diffLines, diffStats, MAX_LINES } from "@/lib/diff.ts";
import { versionText } from "@/lib/docs.ts";

export const metadata = { title: "Compare" };

/** "id" or "id:version" */
function parse(v: string | undefined) {
  const [id, ver] = (v ?? "").split(":");
  return { id: id ?? "", version: ver && /^\d+$/.test(ver) ? Number(ver) : null };
}

export default async function Compare({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await auth.requireSession();
  const sp = await searchParams;
  const a = parse(sp.a);
  const b = parse(sp.b);
  const [left, right] = await Promise.all([versionText(s.workspaceId, a.id, a.version), versionText(s.workspaceId, b.id, b.version)]);
  if (!left || !right) notFound();
  // Older version on the left, so "added" means "new in the newer one".
  const [before, after] = a.id === b.id && (b.version ?? Infinity) < (a.version ?? Infinity) ? [right, left] : [left, right];
  const lines = diffLines(before.text, after.text);
  const st = diffStats(lines);
  const name = (x: typeof left) => (a.id === b.id ? `Version ${x.version}` : x.title);
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <Link href={`/app/doc/${a.id}`} className="btn btn-ghost btn-sm"><Icon name="arrowLeft" size={15} /> Back to the document</Link>
      </div>
      <PageHead title="Compare" sub={a.id === b.id ? left.title : undefined} />
      <div className="row compare-head" style={{ gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <span className="badge badge-bad">− {name(before)}</span>
        <Icon name="arrowRight" size={16} />
        <span className="badge badge-ok">+ {name(after)}</span>
        <span className="faint" role="status">{st.added} added · {st.removed} removed · {st.same} unchanged</span>
      </div>
      <div className="card diff" aria-label="Differences">
        {st.added === 0 && st.removed === 0 ? (
          <p className="card-pad muted">The text is the same in both.</p>
        ) : (
          lines.map((l, i) => (
            <div key={i} className={`diff-line ${l.kind}`}>
              <span className="diff-sign" aria-hidden="true">{l.kind === "added" ? "+" : l.kind === "removed" ? "−" : ""}</span>
              <span>{l.kind === "added" && <span className="sr-only">Added: </span>}{l.kind === "removed" && <span className="sr-only">Removed: </span>}{l.text}</span>
            </div>
          ))
        )}
      </div>
      <p className="faint" style={{ marginTop: 8 }}>Compares the text line by line (up to {MAX_LINES} lines per document). Formatting is not compared.</p>
    </>
  );
}
