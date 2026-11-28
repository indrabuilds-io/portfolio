import Link from "next/link";
import { overview } from "@/lib/overview.ts";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ConfirmButton, NewFolder, Snippet, Star } from "@/components/small.tsx";
import { Upload } from "@/components/Upload.tsx";
import { auth } from "@/lib/auth.ts";
import { docKind } from "@/lib/marks.ts";
import { allTags, backfillCategories, categoryCounts, formatBytes, isUuid, isView, listDocuments, listFolders, purgeOldTrash, stats, TRASH_CHOICES, trashDays, viewCounts, VIEWS, type View } from "@/lib/docs.ts";
import { deleteFolderAction, deleteForeverAction, emptyTrashAction, restoreDocAction, setFolderAccessAction, setTrashDaysAction } from "../actions.ts";
import { OnboardingSlot } from "@/components/onboarding-slot.tsx";
import { listViews } from "@p10/core/views.ts";
import { queryOf } from "@p10/core/views-rules.ts";
import { SavedViews } from "@p10/core/ui/saved-views.tsx";
import { BulkBar, BulkCheck } from "@p10/core/ui/bulk.tsx";
import { removeViewAction, saveViewAction } from "../account-actions.ts";
import { bulkDocsAction } from "../actions.ts";

export const metadata = { title: "Documents" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const kind = docKind;

const fmtDate = (d: Date) =>
  new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(d));

export default async function Documents({ searchParams }: { searchParams: SP }) {
  const s = await auth.requireSession();
  const sp = await searchParams;
  const q = one(sp.q).trim();
  const folder = isUuid(one(sp.folder)) ? one(sp.folder) : "";
  const tag = one(sp.tag);
  const category = one(sp.category);
  const sort = one(sp.sort);
  const view: View = isView(one(sp.view)) ? (one(sp.view) as View) : "all";
  if (view === "trash") await purgeOldTrash(s.workspaceId);
  await backfillCategories(s.workspaceId);
  const [cats, keepDays] = await Promise.all([categoryCounts(s.workspaceId), trashDays(s.workspaceId)]);
  const admin = s.role === "owner" || s.role === "admin";
  const [docs, folders, tags, st, counts] = await Promise.all([
    listDocuments(s.workspaceId, { q, folder, tag, sort, view, userId: s.userId, category }),
    listFolders(s.workspaceId),
    allTags(s.workspaceId),
    stats(s.workspaceId),
    viewCounts(s.workspaceId, s.userId),
  ]);
  // U5 strip: only on the plain library (no search, folder, tag, category or other view), so browsing stays focused.
  const plain = !q && !folder && !tag && !category && view === "all";
  const o = plain ? await overview(s.workspaceId) : null;
  const VERB: Record<string, string> = { upload: "uploaded", rename: "renamed", move: "moved", trash: "trashed", restore: "restored", version: "added a version of",
    share: "shared", archive: "archived", folder: "created folder", delete: "deleted", "restore-version": "restored a version of" };
  const VIEW_ICON = { all: "grid", recent: "clock", favorites: "star", archive: "briefcase", trash: "trash" } as const;
  const current = folders.find((f) => f.id === folder);
  const link = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(q && { q }), ...(folder && { folder }), ...(tag && { tag }), ...(category && { category }), ...(sort && { sort }), ...(view !== "all" && { view }), ...patch });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    const str = p.toString();
    return str ? `/app?${str}` : "/app";
  };

  return (
    <>
      <OnboardingSlot />
      <PageHead title={current?.name ?? (view === "all" ? "Documents" : VIEWS[view])} sub={view === "all" && !folder ? `${st.docs} documents · ${st.pages} pages · ${formatBytes(st.bytes)}` : `${docs.length} document${docs.length === 1 ? "" : "s"}`}>
        <form action="/app" className="search-box" role="search">
          <Icon name="search" />
          <input className="input" type="search" name="q" defaultValue={q} placeholder="Search every word in every document" aria-label="Search documents" />
          {folder && <input type="hidden" name="folder" value={folder} />}
          {view !== "all" && <input type="hidden" name="view" value={view} />}
        </form>
      </PageHead>
      {o && o.total > 0 && (
        <div className="grid dd-today">
          <form action="/app/ask" className="card dd-ask" role="search" aria-label="Ask your documents">
            <span className="dd-ask-icon" aria-hidden="true"><Icon name="sparkles" size={18} /></span>
            <input className="input" name="q" maxLength={300} placeholder="Ask your documents a question…" aria-label="Question for your documents" />
            <button className="btn btn-primary">Ask</button>
            <p className="faint dd-ask-note">{o.unreadable ? `${o.total - o.unreadable} of ${o.total} documents searchable · ${o.unreadable} without readable text` : `All ${o.total} documents searchable`} · answers show the page</p>
          </form>
          <section className="card dd-recent" aria-labelledby="dd-rec-h">
            <div className="row between"><h2 id="dd-rec-h" className="dd-h">Recent activity</h2><Link href="/app/activity" className="dd-more">All</Link></div>
            {o.recent.length === 0 ? <p className="faint dd-empty">Nothing yet.</p> : (
              <ul className="dd-list">{o.recent.map((r) => (
                <li key={r.id}><span className="dd-dot" aria-hidden="true" /><span className="dd-li"><strong>{r.who ?? "Someone"} {VERB[r.action] ?? r.action}</strong> <span className="faint">{r.detail}</span></span></li>
              ))}</ul>
            )}
          </section>
        </div>
      )}
      <SavedViews path="/app" current={queryOf(sp)} views={await listViews(auth.app, s, "/app")} save={saveViewAction} remove={removeViewAction} />
      {view === "all" && cats.length > 0 && (
        <nav className="cat-chips" aria-label="Filter by category">
          <Link href={link({ category: "" })} aria-current={!category ? "true" : undefined}>All categories</Link>
          {cats.map((c) => (
            <Link key={c.category} href={link({ category: c.category })} aria-current={category === c.category ? "true" : undefined}>
              {c.category} <span className="n">{c.count}</span>
            </Link>
          ))}
        </nav>
      )}
      {one(sp.moved) === "trash" && (
        <p className="notice" role="status"><Icon name="trash" size={15} /> Moved to the trash. You can restore it from <Link href="/app?view=trash">Trash</Link> for {keepDays} days.</p>
      )}

      <div className="lib">
        <nav className="folders" aria-label="Folders">
          <h2>Library</h2>
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link key={v} href={link({ view: v === "all" ? "" : v, folder: "", tag: "", q: "" })} className="folder-link" aria-current={view === v && !folder}>
              <span className="row" style={{ gap: 8 }}><Icon name={VIEW_ICON[v]} size={16} /> {VIEWS[v]}</span>
              <span className="n">{counts[v]}</span>
            </Link>
          ))}
          <h2 style={{ marginTop: 12 }}>Folders</h2>
          {folders.map((f) => (
            <Link key={f.id} href={link({ folder: f.id, view: "" })} className="folder-link" aria-current={f.id === folder}>
              <span className="row" style={{ gap: 8, minWidth: 0 }}><Icon name="folder" size={16} /> {f.name}{f.restricted && <span title="Owners and admins only" aria-label="(owners and admins only)"><Icon name="shield" size={13} /></span>}</span>
              <span className="n">{f.count}</span>
            </Link>
          ))}
          <NewFolder />
          <a href="/api/export" className="folder-link" download><span className="row" style={{ gap: 8 }}><Icon name="download" size={16} /> Export list (CSV)</span></a>
          {tags.length > 0 && (
            <>
              <h2 style={{ marginTop: 12 }}>Tags</h2>
              <div className="row hide-sm" style={{ flexWrap: "wrap", gap: 6, padding: "0 6px" }}>
                {tags.map((t) => (
                  <Link key={t.tag} href={link({ tag: t.tag === tag ? "" : t.tag })} className={`badge ${t.tag === tag ? "badge-accent" : ""}`}>
                    #{t.tag}
                  </Link>
                ))}
              </div>
            </>
          )}
        </nav>

        <div className="stack" style={{ gap: 16 }}>
          {view === "all" && <Upload folder={folder || undefined} />}
          {view === "trash" && (
            <div className="card card-pad row between trash-bar" style={{ flexWrap: "wrap" }}>
              <span className="muted">Documents in the trash are deleted forever after {keepDays} days. They are not searched or used for answers.</span>
              {admin && (
                <form action={setTrashDaysAction} className="row" style={{ gap: 6 }} key={keepDays} aria-label="Trash retention">
                  <label className="row" style={{ gap: 6 }}>Keep deleted documents for
                    <select className="select" name="days" defaultValue={keepDays} aria-label="Keep deleted documents for" style={{ height: 32, width: "auto" }}>
                      {TRASH_CHOICES.map((d) => <option key={d} value={d}>{d} days</option>)}
                    </select>
                  </label>
                  <button className="btn btn-sm">Save</button>
                </form>
              )}
              {docs.length > 0 && (
                <form action={emptyTrashAction}>
                  <ConfirmButton label="Empty trash" confirm={`Delete all ${docs.length} documents forever? This cannot be undone.`} />
                </form>
              )}
            </div>
          )}
          {view === "archive" && <p className="muted">Archived documents are kept and searchable, but hidden from All documents.</p>}

          {(q || tag) && (
            <div className="row" style={{ flexWrap: "wrap" }}>
              <span className="muted">
                {docs.length} result{docs.length === 1 ? "" : "s"}
                {q && <> for <strong>“{q}”</strong></>}
                {tag && <> tagged <strong>#{tag}</strong></>}
              </span>
              <Link href={link({ q: "", tag: "" })} className="btn btn-ghost btn-sm"><Icon name="x" size={14} /> Clear</Link>
            </div>
          )}

          <div className="card">
            {docs.length === 0 ? (
              q ? (
                <Empty icon="search" title="No matches" sub="Try fewer or different words." />
              ) : view === "trash" ? (
                <Empty icon="trash" title="The trash is empty" sub="Deleted documents wait here before they are removed for good." />
              ) : view === "favorites" ? (
                <Empty icon="star" title="No favorites yet" sub="Star a document to keep it one click away." />
              ) : view === "archive" ? (
                <Empty icon="briefcase" title="Nothing archived" sub="Archive documents you want to keep but rarely need." />
              ) : view === "recent" ? (
                <Empty icon="clock" title="Nothing opened yet" sub="Documents you open or upload show up here." />
              ) : (
                <Empty icon="file" title="Upload your first document" sub="Drop a PDF, Markdown, CSV or text file above. Every word becomes searchable." />
              )
            ) : (
              <>
              <BulkBar id="bulk-docs" noun={["document", "documents"]} action={bulkDocsAction}
                ops={view === "trash" ? [{ value: "restore", label: "Restore" }] : [{ value: "trash", label: "Move to trash", danger: true }, view === "archive" ? { value: "unarchive", label: "Unarchive" } : { value: "archive", label: "Archive" }]} />
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>
                        <Link href={link({ sort: sort === "name" ? "" : "name" })}>Name {sort === "name" && "↓"}</Link>
                      </th>
                      <th className="hide-sm">Folder</th>
                      <th className="hide-sm">
                        <Link href={link({ sort: sort === "size" ? "" : "size" })}>Size {sort === "size" && "↓"}</Link>
                      </th>
                      <th className="hide-sm">
                        <Link href={link({ sort: "" })}>{view === "trash" ? "Deleted" : "Updated"} {!sort && !q && "↓"}</Link>
                      </th>
                      <th><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {docs.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <div className="row" style={{ alignItems: "flex-start", gap: 12 }}>
                            <BulkCheck form="bulk-docs" id={d.id} label={d.title} />
                            <span className={`doc-icon ${kind(d.mime)}`}>{kind(d.mime).toUpperCase()}</span>
                            <div style={{ minWidth: 0 }}>
                              <Link href={`/app/doc/${d.id}${q ? `?q=${encodeURIComponent(q)}` : ""}`} className="doc-title">
                                {d.title}
                              </Link>
                              {d.snippet ? (
                                <Snippet text={d.snippet} />
                              ) : (
                                <div className="faint">
                                  {d.pages} page{d.pages === 1 ? "" : "s"}
                                  {d.tags.length > 0 && <> · {d.tags.map((t) => `#${t}`).join(" ")}</>}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="hide-sm muted">{d.folder_name ?? "—"}</td>
                        <td className="hide-sm muted" style={{ fontVariantNumeric: "tabular-nums" }}>{formatBytes(d.size_bytes)}</td>
                        <td className="hide-sm muted">{fmtDate(d.trashed_at ?? d.updated_at)}</td>
                        <td className="row-actions">
                          {d.trashed_at ? (
                            <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                              <form action={restoreDocAction}>
                                <input type="hidden" name="id" value={d.id} />
                                <button className="btn btn-sm" aria-label={`Restore ${d.title}`}><Icon name="arrowLeft" size={14} /> Restore</button>
                              </form>
                              <form action={deleteForeverAction}>
                                <input type="hidden" name="id" value={d.id} />
                                <ConfirmButton small label="Delete forever" aria={`Delete ${d.title} forever`} confirm={`Delete “${d.title}” forever? This cannot be undone.`} />
                              </form>
                            </div>
                          ) : (
                            <Star id={d.id} on={d.favorite} title={d.title} />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>

          {current && admin && (
            <form action={setFolderAccessAction} className="card card-pad row between folder-access" style={{ flexWrap: "wrap", gap: 10 }} aria-label="Folder access">
              <input type="hidden" name="id" value={current.id} />
              <input type="hidden" name="restricted" value={current.restricted ? "0" : "1"} />
              <span className="row" style={{ gap: 6 }}><Icon name="shield" size={15} /> Who can see this folder: <strong>{current.restricted ? "owners and admins only" : "everyone in the workspace"}</strong></span>
              <button className="btn btn-sm">{current.restricted ? "Open it to everyone" : "Make it owners and admins only"}</button>
            </form>
          )}
          {current && current.count === 0 && (
            <form action={deleteFolderAction}>
              <input type="hidden" name="id" value={current.id} />
              <button className="btn btn-ghost btn-danger btn-sm"><Icon name="trash" size={14} /> Delete empty folder</button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
