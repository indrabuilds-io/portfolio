/**
 * G11 rules (pure, unit tested): column-mapping suggestions, schema change between two uploads,
 * history labels, and chunked-upload sizes.
 */
import { typeOf, type ColType } from "./clean.ts";
import type { Table } from "./csv.ts";

// ---------- Column names ----------

/** "E-mail Address " → "emailaddress": capitals, spaces and punctuation do not matter. */
export const normName = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");

function distance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}

/** Common header words that mean the same thing in exports from different tools. */
const SAME: string[][] = [
  ["email", "emailaddress", "mail", "emailid"],
  ["phone", "phonenumber", "mobile", "tel", "telephone", "cell"],
  ["name", "fullname", "customername", "customer"],
  ["firstname", "givenname", "first"],
  ["lastname", "surname", "familyname", "last"],
  ["company", "companyname", "organisation", "organization", "org", "account"],
  ["zip", "zipcode", "postcode", "postalcode"],
  ["amount", "total", "value", "price"],
  ["date", "createdat", "created", "signupdate", "joined"],
  ["country", "countrycode", "nation"],
];

/** How likely two header names mean the same column: 3 same, 2 synonym, 1 near spelling, 0 no. */
export function nameMatch(a: string, b: string) {
  const x = normName(a), y = normName(b);
  if (!x || !y) return 0;
  if (x === y) return 3;
  if (SAME.some((g) => g.includes(x) && g.includes(y))) return 2;
  if (x.length >= 5 && y.length >= 5 && distance(x, y) <= 2) return 1;
  return 0;
}

/** For each wanted output column, the best unused source column (or null). Best matches are taken first. */
export function suggestMapping(targets: string[], sources: string[]): (string | null)[] {
  const pairs: { t: number; s: number; score: number }[] = [];
  targets.forEach((t, ti) => sources.forEach((s, si) => { const score = nameMatch(t, s); if (score) pairs.push({ t: ti, s: si, score }); }));
  pairs.sort((a, b) => b.score - a.score || a.t - b.t || a.s - b.s);
  const out: (string | null)[] = targets.map(() => null);
  const used = new Set<number>();
  for (const p of pairs) {
    if (out[p.t] !== null || used.has(p.s)) continue;
    out[p.t] = sources[p.s]!;
    used.add(p.s);
  }
  return out;
}

/** "Email, Full name; Phone" or one per line → clean, unique names. */
export function parseTargets(text: string) {
  const seen = new Set<string>();
  return text.split(/[\n,;]/).map((s) => s.trim().slice(0, 80)).filter((s) => {
    const k = s.toLowerCase();
    if (!s || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 60);
}

/** Reads the mapping form (out_0/from_0/pos_0…) into map-step columns, in position order. */
export function readMappingForm(form: Record<string, string>, sources: string[]):
  { cols: { from: string | null; to: string }[] } | { error: string } {
  const rows: { pos: number; i: number; from: string | null; to: string }[] = [];
  for (let i = 0; i < 130; i++) {
    if (!(`out_${i}` in form)) continue;
    const to = (form[`out_${i}`] ?? "").trim().slice(0, 80);
    const fromRaw = form[`from_${i}`] ?? "";
    if (!to || fromRaw === "__skip") continue;
    const from = fromRaw === "__empty" ? null : fromRaw;
    if (from !== null && !sources.includes(from)) return { error: `Column “${from}” is not in this file.` };
    const pos = Number(form[`pos_${i}`]);
    rows.push({ pos: Number.isFinite(pos) ? pos : i + 1, i, from, to });
  }
  if (!rows.length) return { error: "Keep at least one column." };
  const names = new Map<string, string>();
  for (const r of rows) {
    const k = r.to.toLowerCase();
    if (names.has(k)) return { error: `Two columns would be called “${r.to}”. Give each output column its own name.` };
    names.set(k, r.to);
  }
  rows.sort((a, b) => a.pos - b.pos || a.i - b.i);
  return { cols: rows.map(({ from, to }) => ({ from, to })) };
}

// ---------- Schema change between two uploads ----------

export type ColumnChange =
  | { kind: "same"; name: string; type: ColType }
  | { kind: "type"; name: string; was: ColType; now: ColType }
  | { kind: "renamed"; was: string; now: string; type: ColType }
  | { kind: "added"; name: string; type: ColType }
  | { kind: "removed"; name: string; type: ColType };

/** What changed from an older upload to a newer one: columns added, removed, probably renamed, or changed type; rows and order. */
export function schemaDiff(older: Table, newer: Table) {
  const types = (t: Table) => new Map(t.headers.map((h, i) => [h, typeOf(t.rows.slice(0, 2000).map((r) => r[i] ?? ""))]));
  const ta = types(older), tb = types(newer);
  const changes: ColumnChange[] = [];
  const goneA = older.headers.filter((h) => !newer.headers.includes(h));
  const newB = newer.headers.filter((h) => !older.headers.includes(h));
  for (const h of older.headers.filter((x) => newer.headers.includes(x))) {
    const was = ta.get(h)!, now = tb.get(h)!;
    // An empty column on one side is not a type change worth flagging.
    changes.push(was !== now && was !== "empty" && now !== "empty" ? { kind: "type", name: h, was, now } : { kind: "same", name: h, type: now });
  }
  const guess = suggestMapping(newB, goneA);
  const renamedFrom = new Set<string>();
  newB.forEach((h, i) => {
    const from = guess[i];
    if (from) { renamedFrom.add(from); changes.push({ kind: "renamed", was: from, now: h, type: tb.get(h)! }); }
    else changes.push({ kind: "added", name: h, type: tb.get(h)! });
  });
  for (const h of goneA) if (!renamedFrom.has(h)) changes.push({ kind: "removed", name: h, type: ta.get(h)! });
  const shared = older.headers.filter((h) => newer.headers.includes(h));
  const reordered = shared.join("\u0001") !== newer.headers.filter((h) => older.headers.includes(h)).join("\u0001");
  const rank = { removed: 0, renamed: 1, type: 2, added: 3, same: 4 };
  changes.sort((a, b) => rank[a.kind] - rank[b.kind]);
  const count = (k: ColumnChange["kind"]) => changes.filter((c) => c.kind === k).length;
  const breaking = count("removed") + count("renamed") + count("type");
  return {
    changes, reordered,
    rows: { was: older.rows.length, now: newer.rows.length },
    summary: breaking === 0 && count("added") === 0
      ? `Same columns${reordered ? " (in a different order)" : ""}. A recipe from the older file will work as is.`
      : `${[count("removed") && `${count("removed")} removed`, count("renamed") && `${count("renamed")} probably renamed`, count("type") && `${count("type")} changed type`, count("added") && `${count("added")} added`].filter(Boolean).join(", ")}.${breaking ? " Steps that use removed or renamed columns will be skipped unless you map them." : ""}`,
  };
}

// ---------- Processing history ----------

export const HISTORY_LABEL: Record<string, string> = {
  upload: "Uploaded", step: "Added a step", undo: "Undid a step", clear: "Started over", recipe: "Used a saved recipe",
  map: "Mapped columns", rename: "Renamed the dataset", restore: "Restored an earlier point", export: "Downloaded",
};

// ---------- Chunked upload ----------

/** Files above this go up in parts (server actions accept 2 MB; parts stay well under it). */
export const CHUNK_BYTES = 1024 * 1024;
export const MAX_UPLOAD_BYTES = 24 * 1024 * 1024;
export const partsFor = (size: number) => Math.max(1, Math.ceil(size / CHUNK_BYTES));
