/** RFC 4180 CSV reading and writing, with delimiter detection. No dependencies. */

export type Table = { headers: string[]; rows: string[][] };

/** Picks the delimiter that gives the most consistent column count over the first lines. */
export function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 20).filter((l) => l.trim());
  let best = ",";
  let bestScore = -1;
  for (const d of [",", ";", "\t", "|"]) {
    const counts = sample.map((l) => splitLine(l, d).length);
    if (!counts.length || counts[0]! < 2) continue;
    const same = counts.filter((c) => c === counts[0]).length;
    const score = same * 10 + counts[0]!;
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

function splitLine(line: string, d: string) {
  return parseCsv(line, d)[0] ?? [];
}

export function parseCsv(input: string, delimiter = ","): string[][] {
  const text = input.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
      continue;
    }
    if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Turns raw rows into a table: first row = headers, short rows padded, blank header names filled. */
export function toTable(raw: string[][]): Table {
  const nonEmpty = raw.filter((r) => r.some((c) => c.trim() !== ""));
  if (!nonEmpty.length) return { headers: [], rows: [] };
  const width = Math.max(...nonEmpty.map((r) => r.length));
  const seen = new Map<string, number>();
  const headers = Array.from({ length: width }, (_, i) => {
    const h = (nonEmpty[0]![i] ?? "").trim() || `Column ${i + 1}`;
    const n = (seen.get(h) ?? 0) + 1;
    seen.set(h, n);
    return n > 1 ? `${h} (${n})` : h;
  });
  const rows = raw.slice(raw.indexOf(nonEmpty[0]!) + 1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  // Drop trailing fully empty lines only; empty rows in the middle are reported as an issue.
  while (rows.length && rows.at(-1)!.every((c) => c === "")) rows.pop();
  return { headers, rows };
}

export function toCsv(t: Table): string {
  const esc = (v: string) => {
    // Protect spreadsheet users from formula injection.
    const s = /^[=+\-@\t\r]/.test(v) && !/^-?\d/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [t.headers, ...t.rows].map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}
