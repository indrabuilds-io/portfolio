/**
 * Line-by-line comparison of two texts (longest common subsequence), like a simple "track changes".
 * Pure function, unit tested. Large inputs are capped so a comparison can never hang the server.
 */
export type DiffLine = { kind: "same" | "added" | "removed"; text: string };

export const MAX_LINES = 1500;

/**
 * Splits text into comparable units: lines, then sentences. PDF text breaks lines in the middle of sentences,
 * so a line that continues a sentence (previous line has no end punctuation, this one starts in lowercase)
 * is joined back first. Otherwise the same sentence wrapped differently would look "changed".
 */
export function units(text: string) {
  const lines: string[] = [];
  for (const raw of text.split(/\n+/)) {
    const l = raw.trim();
    if (!l) continue;
    const prev = lines[lines.length - 1];
    if (prev !== undefined && !/[.!?:;]$/.test(prev) && /^[a-z(]/.test(l)) lines[lines.length - 1] = `${prev} ${l}`;
    else lines.push(l);
  }
  return lines
    .flatMap((l) => l.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/))
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, MAX_LINES);
}

export function diffLines(before: string, after: string): DiffLine[] {
  const a = units(before);
  const b = units(after);
  const n = a.length;
  const m = b.length;
  // lcs[i][j] = length of the common part of a[i..] and b[j..]
  const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i]! });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ kind: "removed", text: a[i++]! });
    } else {
      out.push({ kind: "added", text: b[j++]! });
    }
  }
  while (i < n) out.push({ kind: "removed", text: a[i++]! });
  while (j < m) out.push({ kind: "added", text: b[j++]! });
  return out;
}

export function diffStats(lines: DiffLine[]) {
  return {
    added: lines.filter((l) => l.kind === "added").length,
    removed: lines.filter((l) => l.kind === "removed").length,
    same: lines.filter((l) => l.kind === "same").length,
  };
}
