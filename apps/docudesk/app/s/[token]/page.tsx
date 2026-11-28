import { notFound } from "next/navigation";
import { BrandMark } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { formatBytes, openShare } from "@/lib/docs.ts";

export const metadata = { title: "Shared document", robots: { index: false } };

export default async function SharedDoc({ params }: { params: Promise<{ token: string }> }) {
  await auth.ready();
  const token = (await params).token;
  const r = await openShare(token, true);
  if (!r) notFound();
  return (
    <main id="main" tabIndex={-1} className="share-page">
      <div className="card share-card">
        <div className="row" style={{ gap: 10 }}><BrandMark brand={brand} size={28} /><strong>Shared with you</strong></div>
        {"gone" in r ? (
          <div className="stack" style={{ justifyItems: "center", textAlign: "center", padding: "32px 0" }} role="status">
            <Icon name="clock" size={28} />
            <h1 style={{ fontSize: 22 }}>{r.gone}</h1>
            <p className="muted">Ask the person who sent it for a new link.</p>
          </div>
        ) : (
          <>
            <div className="row between" style={{ flexWrap: "wrap", gap: 12 }}>
              <div>
                <h1 style={{ fontSize: 24 }}>{r.doc.title}</h1>
                <p className="faint">From {r.doc.workspace_name} · {r.doc.pages} page{r.doc.pages === 1 ? "" : "s"} · {formatBytes(r.doc.size_bytes)} ·
                  link expires {new Date(r.doc.expires_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
              </div>
              <a className="btn btn-primary" href={`/s/${token}/file`}><Icon name="download" /> Download</a>
            </div>
            <div className="text-view share-text">{r.doc.content.slice(0, 20000) || "No text preview for this file."}</div>
          </>
        )}
      </div>
    </main>
  );
}
