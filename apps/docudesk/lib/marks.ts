// Snippet markers: search highlights are split on these in React instead of rendering HTML.
export const MARK_START = "\u0002";
export const MARK_END = "\u0003";

export function splitMarks(s: string): { text: string; hit: boolean }[] {
  const out: { text: string; hit: boolean }[] = [];
  for (const part of s.split(MARK_START)) {
    const [hit, rest] = part.includes(MARK_END) ? part.split(MARK_END) : [null, part];
    if (hit) out.push({ text: hit, hit: true });
    if (rest) out.push({ text: rest, hit: false });
  }
  return out;
}

export function docKind(mime: string) {
  if (mime.includes("wordprocessingml")) return "doc";
  return mime === "application/pdf" ? "pdf" : mime === "text/markdown" ? "md" : mime === "text/csv" ? "csv" : "txt";
}
