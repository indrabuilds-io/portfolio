/**
 * PDFs wrap long sentences over several lines, and their text keeps those breaks.
 * Joins a wrapped line back into its sentence: when the next line starts with a small letter,
 * or the line before is long and has no ending mark. Headings (short lines) and list items stay apart.
 */
export function unwrapLines(body: string): string {
  const lines = body.split("\n");
  let out = lines[0] ?? "";
  for (let i = 1; i < lines.length; i++) {
    const prev = lines[i - 1]!.trim();
    const next = lines[i]!.trim();
    const listItem = /^([-•*]\s|\d+[.)]\s)/.test(next);
    const join = prev && next && !listItem && (/^[a-z(]/.test(next) || (prev.length >= 50 && !/[.!?:;]["”’)]?$/.test(prev)));
    out += join ? ` ${next}` : `\n${lines[i]}`;
  }
  return out;
}
