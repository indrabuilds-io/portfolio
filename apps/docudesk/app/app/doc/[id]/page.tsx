import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { ConfirmButton, EditDoc, NewVersion, Star } from "@/components/small.tsx";
import { InsightsPanel } from "@/components/Insights.tsx";
import { savedInsights } from "@/lib/insights.ts";
import { myRatings } from "@p10/core/ai-feedback.ts";
import { auth } from "@/lib/auth.ts";
import { formatBytes, getDocument, listDocuments, listFolders, listShares, listVersions, markViewed, SHARE_DAYS, trashDays } from "@/lib/docs.ts";
import { headers } from "next/headers";
import { CopyField } from "@/components/small.tsx";
import { docKind } from "@/lib/marks.ts";
import { archiveAction, deleteDocAction, deleteForeverAction, restoreDocAction, restoreVersionAction, revokeShareAction, shareAction } from "../../../actions.ts";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props) {
  const s = await auth.getSession();
  const doc = s ? await getDocument(s.workspaceId, (await params).id) : null;
  return { title: doc?.title ?? "Document" };
}

/** Highlights the search words inside the document text (no HTML strings involved). */
function Highlighted({ text, q }: { text: string; q: string }) {
  const words = (q.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []).slice(0, 8);
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return <>{text.split(re).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part))}</>;
}

export default async function DocPage({ params, searchParams }: Props) {
  const s = await auth.requireSession();
  const { id } = await params;
  const sp = await searchParams;
  const doc = await getDocument(s.workspaceId, id, s.userId);
  if (!doc) notFound();
  if (!doc.trashed_at) await markViewed(s.userId, doc.id);
  const [folders, versions, insights, shares, others] = await Promise.all([
    listFolders(s.workspaceId), listVersions(s.workspaceId, doc.id), savedInsights(s.workspaceId, doc.id),
    listShares(s.workspaceId, doc.id), listDocuments(s.workspaceId, { userId: s.userId }),
  ]);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const daysLeft = (d: Date) => Math.max(1, Math.ceil((new Date(d).getTime() - Date.now()) / 86400_000));
  const q = sp.q ?? "";
  const kind = docKind(doc.mime);
  const tab = sp.tab === "text" || kind !== "pdf" ? "text" : "preview";
  const qs = (t: string) => `?tab=${t}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const fmt = (d: Date) =>
    new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(d));

  return (
    <>
      <div className="row between" style={{ marginBottom: 18, flexWrap: "wrap" }}>
        <div className="row" style={{ gap: 14, minWidth: 0 }}>
          <Link href="/app" className="btn btn-ghost btn-icon" aria-label="Back to documents"><Icon name="arrowLeft" /></Link>
          <span className={`doc-icon ${kind}`}>{kind.toUpperCase()}</span>
          <div style={{ minWidth: 0 }}>
            <h1 className="page-title row" style={{ fontSize: 24, gap: 8 }}>{doc.title} {doc.archived_at && <span className="badge">Archived</span>}</h1>
            <p className="faint">{doc.file_name}</p>
          </div>
        </div>
        <div className="toolbar">
          {kind === "pdf" && (
            <nav className="tabs" aria-label="View">
              <Link href={qs("preview")} aria-current={tab === "preview"}>Preview</Link>
              <Link href={qs("text")} aria-current={tab === "text"}>Text</Link>
            </nav>
          )}
          {!doc.trashed_at && <Star id={doc.id} on={doc.favorite} title={doc.title} />}
          <a href={`/api/files/${doc.id}`} className="btn"><Icon name="download" /> Download</a>
        </div>
      </div>
      {doc.trashed_at && (
        <div className="notice notice-warn row between" role="status" style={{ flexWrap: "wrap" }}>
          <span><Icon name="trash" size={15} /> This document is in the trash. It will be deleted forever {await trashDays(s.workspaceId)} days after it was deleted.</span>
          <div className="row" style={{ gap: 8 }}>
            <form action={restoreDocAction}>
              <input type="hidden" name="id" value={doc.id} />
              <button className="btn btn-sm btn-primary"><Icon name="arrowLeft" size={14} /> Restore</button>
            </form>
            <form action={deleteForeverAction}>
              <input type="hidden" name="id" value={doc.id} />
              <ConfirmButton small label="Delete forever" confirm={`Delete “${doc.title}” forever? This cannot be undone.`} />
            </form>
          </div>
        </div>
      )}

      <div className="viewer">
        <div className="card" style={{ overflow: "hidden" }}>
          {tab === "preview" ? (
            <iframe className="viewer-frame" src={`/api/files/${doc.id}?inline=1`} title={`${doc.title} preview`} />
          ) : (
            <div className="text-view">
              {doc.content ? <Highlighted text={doc.content} q={q} /> : <span className="muted">No text could be read from this file.</span>}
            </div>
          )}
        </div>

        <aside className="stack" style={{ gap: 16 }}>
          <section className="card card-pad stack">
            <h2 style={{ fontSize: 15 }}>Details</h2>
            <dl className="meta">
              <dt>Pages</dt><dd>{doc.pages}</dd>
              <dt>Size</dt><dd>{formatBytes(doc.size_bytes)}</dd>
              <dt>Words</dt><dd>{(doc.content.match(/\S+/g)?.length ?? 0).toLocaleString("en")}</dd>
              <dt>Added</dt><dd>{fmt(doc.created_at)}</dd>
              <dt>By</dt><dd>{doc.uploaded_by_name ?? "—"}</dd>
              {Object.entries(doc.meta ?? {}).map(([k, v]) => (
                <span key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{v}</dd></span>
              ))}
            </dl>
          </section>
          {!doc.trashed_at && <InsightsPanel key={doc.version} id={doc.id} initial={insights} pdf={kind === "pdf"} fields={doc.meta} canEdit={s.role !== "viewer"} rating={(await myRatings(s, "insights", [doc.id]))[`insights:${doc.id}`] ?? 0} />}
          {!doc.trashed_at && (
            <section className="card card-pad stack" aria-label="Compare">
              <h2 style={{ fontSize: 15 }}>Compare</h2>
              <form action="/app/compare" className="row" style={{ gap: 8 }}>
                <input type="hidden" name="a" value={doc.id} />
                <select className="select" name="b" aria-label="Compare with" required defaultValue="">
                  <option value="" disabled>Compare with…</option>
                  {versions.length > 0 && (
                    <optgroup label="Older versions of this document">
                      {versions.map((v) => <option key={v.version} value={`${doc.id}:${v.version}`}>Version {v.version}{v.note ? ` · ${v.note}` : ""}</option>)}
                    </optgroup>
                  )}
                  <optgroup label="Other documents">
                    {others.filter((o) => o.id !== doc.id).map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
                  </optgroup>
                </select>
                <button className="btn btn-sm">Compare</button>
              </form>
            </section>
          )}
          {!doc.trashed_at && (
            <section className="card card-pad stack" aria-label="Share link">
              <h2 style={{ fontSize: 15 }}>Share link</h2>
              <p className="faint">Anyone with the link can read and download this document until it expires.</p>
              {shares.map((sh) => (
                <div key={sh.token} className="stack share-row" style={{ gap: 6 }}>
                  <CopyField value={`${origin}/s/${sh.token}`} label={`Share link, expires in ${daysLeft(sh.expires_at)} days`} />
                  <div className="row between">
                    <span className="faint">Expires in {daysLeft(sh.expires_at)} day{daysLeft(sh.expires_at) === 1 ? "" : "s"} · {sh.views} view{sh.views === 1 ? "" : "s"}</span>
                    <form action={revokeShareAction}>
                      <input type="hidden" name="token" value={sh.token} />
                      <button className="btn btn-ghost btn-sm btn-danger">Turn off</button>
                    </form>
                  </div>
                </div>
              ))}
              <form action={shareAction} className="row" style={{ gap: 8 }}>
                <input type="hidden" name="id" value={doc.id} />
                <select className="select" name="days" defaultValue="7" aria-label="Link expires after">
                  {SHARE_DAYS.map((d) => <option key={d} value={d}>Expires after {d} day{d === 1 ? "" : "s"}</option>)}
                </select>
                <SubmitButton className="btn btn-sm" pending="Creating…">Create link</SubmitButton>
              </form>
            </section>
          )}
          <section className="card card-pad stack" aria-label="Versions">
            <h2 style={{ fontSize: 15 }}>Versions</h2>
            <ol className="versions">
              <li className="v-current">
                <div className="row between"><strong>Version {doc.version}</strong><span className="badge badge-ok">Current</span></div>
                <span className="faint">{fmt(doc.updated_at)} · {formatBytes(doc.size_bytes)}{doc.version_note && ` · ${doc.version_note}`}</span>
              </li>
              {versions.map((v) => (
                <li key={v.version}>
                  <div className="row between">
                    <strong>Version {v.version}</strong>
                    <span className="row" style={{ gap: 6 }}>
                      <a className="btn btn-ghost btn-sm" href={`/api/files/${doc.id}?v=${v.version}`} aria-label={`Download version ${v.version}`}><Icon name="download" size={14} /></a>
                      {!doc.trashed_at && (
                        <form action={restoreVersionAction}>
                          <input type="hidden" name="id" value={doc.id} />
                          <input type="hidden" name="version" value={v.version} />
                          <SubmitButton className="btn btn-sm" pending="Restoring…">Restore</SubmitButton>
                        </form>
                      )}
                    </span>
                  </div>
                  <span className="faint">{fmt(v.created_at)} · {formatBytes(v.size_bytes)}{v.note && ` · ${v.note}`}{v.uploaded_by_name && ` · ${v.uploaded_by_name}`}</span>
                </li>
              ))}
            </ol>
            {versions.length === 0 && <p className="faint">No older versions yet. Upload a new version to keep the history.</p>}
            {!doc.trashed_at && <NewVersion id={doc.id} />}
          </section>
          {!doc.trashed_at && (
            <section className="card card-pad stack">
              <h2 style={{ fontSize: 15 }}>Organise</h2>
              <EditDoc doc={doc} folders={folders} />
            </section>
          )}
          <Link href={`/app/ask?doc=${doc.id}`} className="card card-pad lift row" style={{ gap: 12 }}>
            <span className="feature-icon" style={{ width: 36, height: 36 }}><Icon name="sparkles" size={18} /></span>
            <span><strong>Ask about this document</strong><br /><span className="faint">Get answers with page numbers</span></span>
          </Link>
          {!doc.trashed_at && (
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <form action={archiveAction}>
                <input type="hidden" name="id" value={doc.id} />
                <input type="hidden" name="archived" value={doc.archived_at ? "0" : "1"} />
                <SubmitButton className="btn btn-ghost" pending="Saving…">
                  <Icon name="briefcase" /> {doc.archived_at ? "Unarchive" : "Archive"}
                </SubmitButton>
              </form>
              <form action={deleteDocAction}>
                <input type="hidden" name="id" value={doc.id} />
                <SubmitButton className="btn btn-ghost btn-danger" pending="Moving…">
                  <Icon name="trash" /> Move to trash
                </SubmitButton>
              </form>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
