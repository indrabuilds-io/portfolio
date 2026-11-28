import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { sql } from "@p10/core/db.ts";
import { storage } from "@p10/core/storage.ts";
import { chunkPages, extractText, titleFromFileName } from "./extract.ts";
import { MARK_END, MARK_START } from "./marks.ts";
import { notify } from "@p10/core/notify.ts";
import { auth } from "./auth.ts";
import { builtInCategory, CATEGORIES, fieldKey, isCategory, type Category } from "./insight-rules.ts";

/** All queries are scoped to the signed-in workspace; ids from the browser are never trusted alone. */

export type DocRow = {
  id: string;
  title: string;
  file_name: string;
  mime: string;
  size_bytes: number;
  pages: number;
  tags: string[];
  folder_id: string | null;
  folder_name: string | null;
  updated_at: Date;
  trashed_at: Date | null;
  archived_at: Date | null;
  favorite: boolean;
  snippet?: string;
};

/** Library views. "all" hides archived and trashed documents. */
export const VIEWS = { all: "All documents", recent: "Recent", favorites: "Favorites", archive: "Archive", trash: "Trash" } as const;
export type View = keyof typeof VIEWS;
export const isView = (v: unknown): v is View => typeof v === "string" && v in VIEWS;
export const TRASH_DAYS = 30;

export type Folder = { id: string; name: string; count: number; restricted: boolean };

// ---------- Per-folder permissions (G5) ----------
/**
 * Folders marked "owners and admins only" are hidden from members and viewers on every read path below (list, search,
 * open, download, ask, export, counts, activity). Without a session (a public share link: an explicit grant) nothing is
 * filtered. Ctrl+K quick search skips restricted folders for everyone (lib/search.ts).
 */
export async function seesRestricted(): Promise<boolean> {
  const s = await auth.getSession();
  return !s || s.role === "owner" || s.role === "admin";
}
/** SQL condition on a documents row aliased `d`. */
const visible = (all: boolean) =>
  all ? sql()`true` : sql()`(d.folder_id is null or not exists (select 1 from dd_folders rf where rf.id = d.folder_id and rf.restricted))`;

export async function setFolderRestricted(ws: string, user: string, folderId: string, restricted: boolean) {
  if (!isUuid(folderId)) return { error: "Folder not found." };
  if (!(await seesRestricted())) return { error: "Only owners and admins can change who sees a folder." };
  const [f] = await sql()`update dd_folders set restricted = ${restricted} where id = ${folderId} and workspace_id = ${ws} returning name`;
  if (!f) return { error: "Folder not found." };
  await log(ws, user, null, "folder_access", `${f.name}: ${restricted ? "owners and admins only" : "everyone in the workspace"}`);
  return { ok: true as const };
}

// ---------- Trash retention (G5) ----------
export const TRASH_CHOICES = [7, 30, 90, 365] as const;
export async function trashDays(ws: string): Promise<number> {
  const [r] = await sql()`select trash_days from dd_settings where workspace_id = ${ws}`;
  return (r?.trash_days as number | undefined) ?? TRASH_DAYS;
}
export async function setTrashDays(ws: string, user: string, days: number) {
  if (!(TRASH_CHOICES as readonly number[]).includes(days)) return { error: "Choose 7, 30, 90 or 365 days." };
  await sql()`insert into dd_settings (workspace_id, trash_days) values (${ws}, ${days})
    on conflict (workspace_id) do update set trash_days = excluded.trash_days`;
  await log(ws, user, null, "settings", `trash keeps documents for ${days} days`);
  return { ok: true as const };
}

// ---------- Categories (G5) ----------
/** Documents uploaded before categories existed get one from the built-in classifier (a few at a time). */
export async function backfillCategories(ws: string) {
  const rows = await sql()`select id, title, content from dd_documents where workspace_id = ${ws} and category is null limit 100`;
  for (const r of rows) {
    await sql()`update dd_documents set category = ${builtInCategory(r.title as string, (r.content as string).slice(0, 20000))} where id = ${r.id}`;
  }
}
export async function categoryCounts(ws: string): Promise<{ category: Category; count: number }[]> {
  const all = await seesRestricted();
  const rows = await sql()`select d.category, count(*)::int as count from dd_documents d
    where d.workspace_id = ${ws} and d.trashed_at is null and d.archived_at is null and d.category is not null and ${visible(all)}
    group by d.category`;
  const by = new Map(rows.map((r) => [r.category as string, r.count as number]));
  return CATEGORIES.filter((c) => by.has(c)).map((c) => ({ category: c, count: by.get(c)! }));
}
export async function setCategory(ws: string, id: string, category: string) {
  if (!isUuid(id) || !isCategory(category)) return;
  await sql()`update dd_documents set category = ${category} where id = ${id} and workspace_id = ${ws}`;
}

// ---------- Facts → custom fields (G5) ----------
/** Saves one detected fact (label: value) into the document's custom fields, using the same limits as the edit form. */
export async function saveFactAsField(ws: string, user: string, id: string, label: string, value: string) {
  const doc = await getDocument(ws, id);
  if (!doc || doc.trashed_at) return { error: "Document not found." };
  const key = fieldKey(label);
  const val = value.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!key || !val) return { error: "That fact has no value to save." };
  const meta = parseMeta(metaText({ ...doc.meta, [key]: val }));
  if ("error" in meta) return meta;
  await sql()`update dd_documents set meta = ${sql().json(meta as never)}, updated_at = now() where id = ${id} and workspace_id = ${ws}`;
  await log(ws, user, id, "field", `${key}: ${val}`);
  return { ok: true as const, key };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

export async function listFolders(ws: string): Promise<Folder[]> {
  const all = await seesRestricted();
  const rows = await sql()`select f.id, f.name, f.restricted, count(d.id)::int as count
    from dd_folders f left join dd_documents d on d.folder_id = f.id and d.trashed_at is null and d.archived_at is null
    where f.workspace_id = ${ws} and (${all} or not f.restricted) group by f.id order by f.name`;
  return rows as unknown as Folder[];
}

export async function listDocuments(
  ws: string,
  opts: { q?: string; folder?: string; tag?: string; sort?: string; view?: View; userId?: string; category?: string } = {},
): Promise<DocRow[]> {
  const db = sql();
  const vis = visible(await seesRestricted());
  const cat = isCategory(opts.category) ? opts.category : null;
  const view: View = opts.view ?? "all";
  const me = isUuid(opts.userId) ? opts.userId : null;
  // Which documents a view shows. Search covers everything except the trash.
  const inView =
    view === "trash" ? db`d.trashed_at is not null`
    : view === "archive" ? db`d.trashed_at is null and d.archived_at is not null`
    : view === "favorites" ? db`d.trashed_at is null and exists (select 1 from dd_favorites x where x.document_id = d.id and x.user_id = ${me})`
    : view === "recent" ? db`d.trashed_at is null and exists (select 1 from dd_views v where v.document_id = d.id and v.user_id = ${me})`
    : db`d.trashed_at is null and d.archived_at is null`;
  const fav = db`exists (select 1 from dd_favorites x where x.document_id = d.id and x.user_id = ${me}) as favorite`;
  const q = opts.q?.trim().slice(0, 200) ?? "";
  const folder = isUuid(opts.folder) ? opts.folder : null;
  const tag = opts.tag?.trim().slice(0, 40) || null;
  if (q) {
    // Full-text search: title matches rank above body matches; snippet shows where it matched.
    const rows = await db`
      with query as (select websearch_to_tsquery('english', ${q}) as tq)
      select d.id, d.title, d.file_name, d.mime, d.size_bytes, d.pages, d.tags, d.folder_id, d.category,
             f.name as folder_name, d.updated_at, d.trashed_at, d.archived_at, ${fav},
             ts_headline('english', d.content, query.tq,
               ${`StartSel=${MARK_START}, StopSel=${MARK_END}, MaxWords=28, MinWords=12, MaxFragments=2, FragmentDelimiter=" … "`}) as snippet
      from dd_documents d cross join query
      left join dd_folders f on f.id = d.folder_id
      where d.workspace_id = ${ws} and ${view === "all" ? db`d.trashed_at is null` : inView}
        and (d.tsv @@ query.tq or d.title ilike ${"%" + q.replace(/[\\%_]/g, "\\$&") + "%"})
        and (${folder}::uuid is null or d.folder_id = ${folder})
        and (${tag}::text is null or ${tag} = any(d.tags))
        and (${cat}::text is null or d.category = ${cat}) and ${vis}
      order by ts_rank(d.tsv, query.tq) desc, d.updated_at desc
      limit 50`;
    return rows as unknown as DocRow[];
  }
  const order =
    opts.sort === "name" ? db`d.title asc`
    : opts.sort === "size" ? db`d.size_bytes desc`
    : view === "trash" ? db`d.trashed_at desc`
    : view === "recent" ? db`(select v.viewed_at from dd_views v where v.document_id = d.id and v.user_id = ${me}) desc`
    : db`d.updated_at desc`;
  const rows = await db`
    select d.id, d.title, d.file_name, d.mime, d.size_bytes, d.pages, d.tags, d.folder_id, d.category,
           f.name as folder_name, d.updated_at, d.trashed_at, d.archived_at, ${fav}
    from dd_documents d left join dd_folders f on f.id = d.folder_id
    where d.workspace_id = ${ws} and ${inView}
      and (${folder}::uuid is null or d.folder_id = ${folder})
      and (${tag}::text is null or ${tag} = any(d.tags))
      and (${cat}::text is null or d.category = ${cat}) and ${vis}
    order by ${order}
    limit ${view === "recent" ? 20 : 200}`;
  return rows as unknown as DocRow[];
}

export async function getDocument(ws: string, id: string, userId: string | null = null) {
  if (!isUuid(id)) return null;
  const me = isUuid(userId) ? userId : null;
  const [row] = await sql()`
    select d.*, f.name as folder_name, u.name as uploaded_by_name,
      exists (select 1 from dd_favorites x where x.document_id = d.id and x.user_id = ${me}) as favorite
    from dd_documents d
    left join dd_folders f on f.id = d.folder_id
    left join core_users u on u.id = d.uploaded_by
    where d.workspace_id = ${ws} and d.id = ${id} and ${visible(await seesRestricted())}`;
  return (row ?? null) as
    | (DocRow & {
        content: string; storage_key: string; created_at: Date; uploaded_by_name: string | null;
        version: number; version_note: string; sha256: string | null; meta: Record<string, string>;
      })
    | null;
}

export async function stats(ws: string) {
  const [r] = await sql()`select count(*)::int as docs, coalesce(sum(size_bytes), 0)::bigint as bytes,
      coalesce(sum(pages), 0)::int as pages,
      (select count(*)::int from dd_folders where workspace_id = ${ws}) as folders
    from dd_documents d where d.workspace_id = ${ws} and d.trashed_at is null and d.archived_at is null and ${visible(await seesRestricted())}`;
  return { docs: r.docs as number, bytes: Number(r.bytes), pages: r.pages as number, folders: r.folders as number };
}

/** Documents whose text could not be read (so search cannot find them), with the same visibility as stats(). */
export async function unreadableCount(ws: string) {
  const [r] = await sql()`select count(*)::int as n from dd_documents d where d.workspace_id = ${ws} and d.trashed_at is null
    and d.archived_at is null and trim(d.content) = '' and ${visible(await seesRestricted())}`;
  return r!.n as number;
}

export async function allTags(ws: string): Promise<{ tag: string; count: number }[]> {
  const rows = await sql()`select t as tag, count(*)::int as count
    from dd_documents d, unnest(d.tags) as t where d.workspace_id = ${ws} and d.trashed_at is null and ${visible(await seesRestricted())}
    group by t order by count desc, t limit 30`;
  return rows as unknown as { tag: string; count: number }[];
}

export async function recentActivity(ws: string, limit = 8) {
  const rows = await sql()`select a.action, a.detail, a.created_at, a.document_id, u.name as user_name
    from dd_activity a left join core_users u on u.id = a.user_id left join dd_documents d on d.id = a.document_id
    where a.workspace_id = ${ws} and (a.document_id is null or d.id is null or ${visible(await seesRestricted())})
    order by a.created_at desc, a.id desc limit ${limit}`;
  return rows as unknown as { action: string; detail: string; created_at: Date; document_id: string | null; user_name: string | null }[];
}

async function log(ws: string, user: string, doc: string | null, action: string, detail: string) {
  await sql()`insert into dd_activity (workspace_id, user_id, document_id, action, detail)
    values (${ws}, ${user}, ${doc}, ${action}, ${detail.slice(0, 200)})`;
}

export async function uploadDocument(
  ws: string,
  user: string,
  file: { name: string; bytes: Uint8Array },
  folder: string | null,
): Promise<{ id: string } | { error: string }> {
  const name = file.name.replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "file";
  const ex = await extractText(name, file.bytes);
  if ("error" in ex) return ex;
  const sha = fingerprint(file.bytes);
  const [dup] = await sql()`select title, trashed_at from dd_documents where workspace_id = ${ws} and sha256 = ${sha} limit 1`;
  if (dup) {
    return { error: dup.trashed_at
      ? `This exact file is in the trash as “${dup.title}”. Restore it instead of uploading again.`
      : `This exact file is already here as “${dup.title}”.` };
  }
  const folderId = isUuid(folder) ? folder : null;
  if (folderId) {
    const [f] = await sql()`select restricted from dd_folders where id = ${folderId} and workspace_id = ${ws}`;
    if (!f || (f.restricted && !(await seesRestricted()))) return { error: "That folder no longer exists." };
  }
  const key = `${ws}/${randomUUID()}`;
  await storage("docudesk").put(key, file.bytes, ex.mime);
  const content = ex.pages.join("\n\n");
  try {
    const id = await sql().begin(async (tx) => {
      const [d] = await tx`insert into dd_documents
        (workspace_id, folder_id, title, file_name, mime, size_bytes, pages, storage_key, content, uploaded_by, sha256, category)
        values (${ws}, ${folderId}, ${titleFromFileName(name)}, ${name}, ${ex.mime}, ${file.bytes.byteLength},
          ${Math.max(1, ex.pages.length)}, ${key}, ${content}, ${user}, ${sha}, ${builtInCategory(titleFromFileName(name), content.slice(0, 20000))})
        returning id`;
      for (const [i, c] of chunkPages(ex.pages).entries()) {
        await tx`insert into dd_chunks (document_id, workspace_id, idx, page, body)
          values (${d.id}, ${ws}, ${i}, ${c.page}, ${c.body})`;
      }
      return d.id as string;
    });
    await log(ws, user, id, "upload", titleFromFileName(name));
    await markViewed(user, id);
    return { id };
  } catch (e) {
    await storage("docudesk").remove(key).catch(() => {});
    throw e;
  }
}

export async function updateDocument(
  ws: string,
  user: string,
  id: string,
  patch: { title?: string; folder?: string | null; tags?: string[]; meta?: string },
) {
  const doc = await getDocument(ws, id);
  if (!doc) return { error: "Document not found." };
  const title = patch.title?.trim().slice(0, 120) || doc.title;
  let folderId = doc.folder_id;
  if (patch.folder !== undefined) {
    folderId = isUuid(patch.folder) ? patch.folder : null;
    if (folderId) {
      const [f] = await sql()`select restricted from dd_folders where id = ${folderId} and workspace_id = ${ws}`;
      if (!f || (f.restricted && !(await seesRestricted()))) return { error: "That folder no longer exists." };
    }
  }
  const tags = patch.tags
    ? [...new Set(patch.tags.map((t) => t.trim().toLowerCase().replace(/[^a-z0-9-]/g, "")).filter(Boolean))].slice(0, 8)
    : doc.tags;
  const meta = patch.meta === undefined ? doc.meta : parseMeta(patch.meta);
  if ("error" in meta) return meta;
  await sql()`update dd_documents set title = ${title}, folder_id = ${folderId}, tags = ${tags}, meta = ${sql().json(meta as never)}, updated_at = now()
    where id = ${id} and workspace_id = ${ws}`;
  if (title !== doc.title) await log(ws, user, id, "rename", `${doc.title} → ${title}`);
  if (folderId !== doc.folder_id) await log(ws, user, id, "move", title);
  return { ok: true as const };
}

/** Moves a document to the trash. It can be restored for TRASH_DAYS days. */
export async function trashDocument(ws: string, user: string, id: string) {
  const doc = await getDocument(ws, id);
  if (!doc) return { error: "Document not found." };
  if (doc.trashed_at) return { ok: true as const };
  await sql()`update dd_documents set trashed_at = now() where id = ${id} and workspace_id = ${ws}`;
  await log(ws, user, id, "trash", doc.title);
  return { ok: true as const };
}

export async function restoreDocument(ws: string, user: string, id: string) {
  const doc = await getDocument(ws, id);
  if (!doc) return { error: "Document not found." };
  if (!doc.trashed_at) return { ok: true as const };
  // If its folder was deleted meanwhile, the folder link is already empty (on delete set null).
  await sql()`update dd_documents set trashed_at = null, updated_at = now() where id = ${id} and workspace_id = ${ws}`;
  await log(ws, user, id, "restore", doc.title);
  return { ok: true as const };
}

/** Deletes for good. Only documents already in the trash can be deleted forever. */
export async function deleteForever(ws: string, user: string, id: string) {
  const doc = await getDocument(ws, id);
  if (!doc) return { error: "Document not found." };
  if (!doc.trashed_at) return { error: "Move the document to the trash first." };
  await removeRows(ws, [{ id, storage_key: doc.storage_key }]);
  await log(ws, user, null, "delete", doc.title);
  return { ok: true as const };
}

export async function emptyTrash(ws: string, user: string) {
  const rows = await sql()`select id, storage_key from dd_documents where workspace_id = ${ws} and trashed_at is not null`;
  await removeRows(ws, rows as unknown as { id: string; storage_key: string }[]);
  if (rows.length) await log(ws, user, null, "empty", `${rows.length} document${rows.length === 1 ? "" : "s"} deleted forever`);
  return rows.length;
}

/** Removes trashed documents older than TRASH_DAYS. Runs when someone opens the trash. */
export async function purgeOldTrash(ws: string) {
  const rows = await sql()`select id, storage_key from dd_documents
    where workspace_id = ${ws} and trashed_at < now() - make_interval(days => ${await trashDays(ws)})`;
  await removeRows(ws, rows as unknown as { id: string; storage_key: string }[]);
  return rows.length;
}

async function removeRows(ws: string, rows: { id: string; storage_key: string }[]) {
  if (!rows.length) return;
  const ids = rows.map((r) => r.id);
  const old = await sql()`select storage_key from dd_versions where workspace_id = ${ws} and document_id = any(${ids}::uuid[])`;
  await sql()`delete from dd_documents where workspace_id = ${ws} and id = any(${ids}::uuid[])`;
  const keys = new Set([...rows.map((r) => r.storage_key), ...old.map((o) => o.storage_key as string)]);
  for (const k of keys) if (!k.startsWith("seed/")) await storage("docudesk").remove(k).catch(() => {});
}

// ---------- Versions ----------

export const fingerprint = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export type Version = {
  version: number; note: string; file_name: string; mime: string; size_bytes: number; pages: number;
  created_at: Date; uploaded_by_name: string | null;
};

export async function listVersions(ws: string, docId: string) {
  if (!isUuid(docId)) return [];
  const rows = await sql()`select v.version, v.note, v.file_name, v.mime, v.size_bytes, v.pages, v.created_at, u.name as uploaded_by_name
    from dd_versions v left join core_users u on u.id = v.uploaded_by
    where v.workspace_id = ${ws} and v.document_id = ${docId} order by v.version desc`;
  return rows as unknown as Version[];
}

export async function versionFile(ws: string, docId: string, version: number) {
  if (!isUuid(docId) || !Number.isInteger(version)) return null;
  const [v] = await sql()`select file_name, mime, storage_key from dd_versions
    where workspace_id = ${ws} and document_id = ${docId} and version = ${version}`;
  return (v ?? null) as { file_name: string; mime: string; storage_key: string } | null;
}

/**
 * Makes `next` the current file of a document. The current file is first saved as a numbered older version,
 * so nothing is ever lost. Search passages are rebuilt from the new file. Row is locked against two uploads at once.
 */
async function replaceCurrent(
  ws: string, user: string, docId: string,
  next: { file_name: string; mime: string; size: number; pages: string[]; storage_key: string; sha: string; note: string },
) {
  return sql().begin(async (tx) => {
    const [d] = await tx`select * from dd_documents where id = ${docId} and workspace_id = ${ws} and trashed_at is null for update`;
    if (!d) return { error: "Document not found." };
    if (d.sha256 && d.sha256 === next.sha) return { error: "This is the same file as the current version." };
    await tx`insert into dd_versions (document_id, workspace_id, version, note, file_name, mime, size_bytes, pages, storage_key, sha256, uploaded_by, created_at)
      values (${docId}, ${ws}, ${d.version}, ${d.version_note}, ${d.file_name}, ${d.mime}, ${d.size_bytes}, ${d.pages},
        ${d.storage_key}, ${d.sha256}, ${d.uploaded_by}, ${d.updated_at})`;
    const content = next.pages.join("\n\n");
    await tx`update dd_documents set file_name = ${next.file_name}, mime = ${next.mime}, size_bytes = ${next.size},
        pages = ${Math.max(1, next.pages.length)}, storage_key = ${next.storage_key}, content = ${content}, sha256 = ${next.sha},
        version = version + 1, version_note = ${next.note}, uploaded_by = ${user}, updated_at = now(),
        category = ${builtInCategory(d.title as string, content.slice(0, 20000))}
      where id = ${docId}`;
    await tx`delete from dd_chunks where document_id = ${docId}`;
    for (const [i, c] of chunkPages(next.pages).entries()) {
      await tx`insert into dd_chunks (document_id, workspace_id, idx, page, body) values (${docId}, ${ws}, ${i}, ${c.page}, ${c.body})`;
    }
    return { ok: true as const, version: (d.version as number) + 1, title: d.title as string };
  });
}

export async function uploadVersion(ws: string, user: string, docId: string, file: { name: string; bytes: Uint8Array }, note: string) {
  if (!isUuid(docId) || !(await getDocument(ws, docId))) return { error: "Document not found." }; // includes folder permissions
  const name = file.name.replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "file";
  const ex = await extractText(name, file.bytes);
  if ("error" in ex) return ex;
  const sha = fingerprint(file.bytes);
  const key = `${ws}/${randomUUID()}`;
  await storage("docudesk").put(key, file.bytes, ex.mime);
  const r = await replaceCurrent(ws, user, docId, {
    file_name: name, mime: ex.mime, size: file.bytes.byteLength, pages: ex.pages, storage_key: key, sha,
    note: note.trim().slice(0, 200) || "New version uploaded",
  });
  if ("error" in r) {
    await storage("docudesk").remove(key).catch(() => {});
    return r;
  }
  await log(ws, user, docId, "version", `${r.title} (version ${r.version})`);
  await markViewed(user, docId);
  return r;
}

/** Restores an older version by making a copy of it the newest version. The version it replaces stays in the history. */
export async function restoreVersion(ws: string, user: string, docId: string, version: number) {
  const v = await versionFile(ws, docId, version);
  if (!v) return { error: "That version does not exist." };
  const bytes = await storage("docudesk").get(v.storage_key);
  if (!bytes) return { error: "The file of that version is missing." };
  const ex = await extractText(v.file_name, bytes);
  if ("error" in ex) return ex;
  const r = await replaceCurrent(ws, user, docId, {
    file_name: v.file_name, mime: ex.mime, size: bytes.byteLength, pages: ex.pages, storage_key: v.storage_key,
    sha: fingerprint(bytes), note: `Restored from version ${version}`,
  });
  if ("error" in r) return r;
  await log(ws, user, docId, "restore-version", `${r.title}: version ${version} is current again`);
  return r;
}

export async function setArchived(ws: string, user: string, id: string, archived: boolean) {
  const doc = await getDocument(ws, id);
  if (!doc || doc.trashed_at) return { error: "Document not found." };
  await sql()`update dd_documents set archived_at = ${archived ? new Date() : null} where id = ${id} and workspace_id = ${ws}`;
  await log(ws, user, id, archived ? "archive" : "unarchive", doc.title);
  return { ok: true as const };
}

/** Favorites are personal: each person stars their own documents. */
export async function setFavorite(ws: string, user: string, id: string, on: boolean) {
  const doc = await getDocument(ws, id);
  if (!doc || doc.trashed_at) return { error: "Document not found." };
  if (on) await sql()`insert into dd_favorites (user_id, document_id) values (${user}, ${id}) on conflict do nothing`;
  else await sql()`delete from dd_favorites where user_id = ${user} and document_id = ${id}`;
  return { ok: true as const };
}

/** Remembers that this person opened the document (for "Recent"). */
export async function markViewed(user: string, id: string) {
  await sql()`insert into dd_views (user_id, document_id) values (${user}, ${id})
    on conflict (user_id, document_id) do update set viewed_at = now()`;
}

export async function viewCounts(ws: string, user: string) {
  const [c] = await sql()`select
      count(*) filter (where trashed_at is null and archived_at is null)::int as "all",
      count(*) filter (where trashed_at is null and exists (select 1 from dd_views v where v.document_id = d.id and v.user_id = ${user}))::int as recent,
      count(*) filter (where trashed_at is null and exists (select 1 from dd_favorites x where x.document_id = d.id and x.user_id = ${user}))::int as favorites,
      count(*) filter (where trashed_at is null and archived_at is not null)::int as archive,
      count(*) filter (where trashed_at is not null)::int as trash
    from dd_documents d where d.workspace_id = ${ws} and ${visible(await seesRestricted())}`;
  return { ...(c as unknown as Record<View, number>), recent: Math.min(20, c.recent as number) };
}

export async function createFolder(ws: string, user: string, name: string) {
  const n = name.trim().slice(0, 60);
  if (!n) return { error: "Please give the folder a name." };
  const [dup] = await sql()`select 1 from dd_folders where workspace_id = ${ws} and lower(name) = lower(${n})`;
  if (dup) return { error: "A folder with this name already exists." };
  const [f] = await sql()`insert into dd_folders (workspace_id, name) values (${ws}, ${n}) returning id`;
  await log(ws, user, null, "folder", n);
  return { id: f.id as string };
}

export async function deleteFolder(ws: string, id: string) {
  if (!isUuid(id)) return;
  // Documents inside are kept and move to "No folder".
  await sql()`delete from dd_folders where id = ${id} and workspace_id = ${ws}`;
}

/** Custom fields typed as "Key: value" lines → { Key: value }. Up to 12 fields. */
export function parseMeta(input: string): Record<string, string> | { error: string } {
  const out: Record<string, string> = {};
  for (const line of input.split("\n")) {
    if (!line.trim()) continue;
    const i = line.indexOf(":");
    if (i < 1) return { error: `Write custom fields as “Key: value”. This line has no key: “${line.trim().slice(0, 40)}”.` };
    const key = line.slice(0, i).trim().slice(0, 40);
    const value = line.slice(i + 1).trim().slice(0, 200);
    if (key && value) out[key] = value;
  }
  if (Object.keys(out).length > 12) return { error: "Up to 12 custom fields per document." };
  return out;
}

export const metaText = (meta: Record<string, string>) => Object.entries(meta).map(([k, v]) => `${k}: ${v}`).join("\n");

// ---------- Compare ----------

/** Text of a document's current version, or of an older version (re-read from its stored file). */
export async function versionText(ws: string, docId: string, version: number | null) {
  const doc = await getDocument(ws, docId);
  if (!doc) return null;
  if (version === null || version === doc.version) return { title: doc.title, version: doc.version, text: doc.content };
  const v = await versionFile(ws, doc.id, version);
  if (!v) return null;
  const bytes = await storage("docudesk").get(v.storage_key);
  if (!bytes) return null;
  const ex = await extractText(v.file_name, bytes);
  if ("error" in ex) return null;
  return { title: doc.title, version, text: ex.pages.join("\n\n") };
}

// ---------- Share links ----------

export const SHARE_DAYS = [1, 7, 30] as const;

export async function createShare(ws: string, user: string, docId: string, days: number) {
  const doc = await getDocument(ws, docId);
  if (!doc || doc.trashed_at) return { error: "Document not found." };
  if (!SHARE_DAYS.includes(days as 1)) return { error: "Choose 1, 7 or 30 days." };
  const token = randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "").slice(0, 8);
  await sql()`insert into dd_shares (token, document_id, workspace_id, created_by, expires_at)
    values (${token}, ${doc.id}, ${ws}, ${user}, now() + make_interval(days => ${days}))`;
  await log(ws, user, doc.id, "share", `${doc.title} (${days} day${days === 1 ? "" : "s"})`);
  return { token };
}

export async function listShares(ws: string, docId: string) {
  if (!isUuid(docId)) return [];
  const rows = await sql()`select token, expires_at, views, created_at from dd_shares
    where workspace_id = ${ws} and document_id = ${docId} and revoked_at is null and expires_at > now() order by created_at desc`;
  return rows as unknown as { token: string; expires_at: Date; views: number; created_at: Date }[];
}

export async function revokeShare(ws: string, user: string, token: string) {
  const [r] = await sql()`update dd_shares set revoked_at = now() where token = ${token} and workspace_id = ${ws} and revoked_at is null
    returning document_id`;
  if (r) await log(ws, user, r.document_id as string, "unshare", "stopped a share link");
}

/** What a share link opens. Expired, revoked or trashed → a reason instead of the document. */
export async function openShare(token: string, countView: boolean) {
  if (!/^[a-f0-9]{40}$/.test(token)) return null;
  const [r] = await sql()`select s.expires_at, s.revoked_at, s.created_by, s.views, d.id, d.title, d.file_name, d.mime, d.storage_key, d.content, d.pages,
      d.size_bytes, d.trashed_at, d.workspace_id, w.name as workspace_name
    from dd_shares s join dd_documents d on d.id = s.document_id join core_workspaces w on w.id = s.workspace_id
    where s.token = ${token}`;
  if (!r) return null;
  if (r.revoked_at || r.trashed_at) return { gone: "This link was turned off by the owner." as const };
  if (new Date(r.expires_at as Date) <= new Date()) return { gone: "This link has expired." as const };
  if (countView) {
    await sql()`update dd_shares set views = views + 1 where token = ${token}`;
    // Tell the person who made the link (once per unread notification, not on every view).
    if (r.created_by) await notify("docudesk", r.workspace_id as string, { to: [r.created_by as string], kind: "share_opened", href: `/app/doc/${r.id}`,
      dedupe: `share:${token}`, body: `Someone opened your share link for “${r.title}”.` });
  }
  return { doc: r as unknown as { id: string; title: string; file_name: string; mime: string; storage_key: string; content: string;
    pages: number; size_bytes: number; workspace_name: string; expires_at: Date } };
}

// ---------- Export ----------

/** CSV of the document list. Values starting with = + - @ get a leading apostrophe so spreadsheets never run them. */
export async function exportCsv(ws: string) {
  const rows = await sql()`select d.title, d.file_name, f.name as folder, d.tags, d.pages, d.size_bytes, d.version, d.updated_at,
      d.archived_at is not null as archived, d.meta
    from dd_documents d left join dd_folders f on f.id = d.folder_id
    where d.workspace_id = ${ws} and d.trashed_at is null and ${visible(await seesRestricted())} order by d.title`;
  const cell = (v: unknown) => {
    const s = String(v ?? "");
    return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const head = ["Title", "File", "Folder", "Tags", "Pages", "Size (bytes)", "Version", "Updated (UTC)", "Archived", "Custom fields"];
  const lines = rows.map((r) =>
    [r.title, r.file_name, r.folder ?? "", (r.tags as string[]).join(", "), r.pages, r.size_bytes, r.version,
      new Date(r.updated_at as Date).toISOString().slice(0, 16).replace("T", " "), r.archived ? "yes" : "no",
      metaText(r.meta as Record<string, string>).replace(/\n/g, "; ")].map(cell).join(","),
  );
  return "\uFEFF" + [head.map(cell).join(","), ...lines].join("\r\n") + "\r\n";
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
