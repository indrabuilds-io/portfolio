/**
 * Tiny PDF writer for the demo documents (text only, Helvetica, A4, auto page breaks).
 * Lines starting with "# " become headings. Keeps the app free of a PDF-writing dependency.
 */
const W = 595;
const H = 842;
const MARGIN = 64;

// Approximate Helvetica width per character at 1pt (good enough for wrapping).
function textWidth(s: string, size: number) {
  let w = 0;
  for (const ch of s) w += /[il.,:;'|!]/.test(ch) ? 0.28 : /[mwMW]/.test(ch) ? 0.83 : /[A-Z]/.test(ch) ? 0.66 : 0.52;
  return w * size;
}

function wrap(line: string, size: number, max: number): string[] {
  const words = line.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (textWidth(next, size) > max && cur) {
      out.push(cur);
      cur = w;
    } else cur = next;
  }
  out.push(cur);
  return out;
}

const esc = (s: string) => s.replace(/[^\x20-\x7e]/g, "-").replace(/([\\()])/g, "\\$1");

export function makePdf(title: string, body: string): Uint8Array {
  type L = { text: string; size: number; bold: boolean; gap: number };
  const lines: L[] = [{ text: title, size: 22, bold: true, gap: 34 }];
  for (const raw of body.split("\n")) {
    if (!raw.trim()) {
      lines.push({ text: "", size: 11, bold: false, gap: 8 });
      continue;
    }
    const heading = raw.startsWith("# ");
    const size = heading ? 14 : 11;
    const text = heading ? raw.slice(2) : raw;
    wrap(text, size, W - MARGIN * 2).forEach((t, i) =>
      lines.push({ text: t, size, bold: heading, gap: heading && i === 0 ? 26 : size * 1.55 }),
    );
  }

  const pages: string[] = [];
  let ops: string[] = [];
  let y = H - MARGIN;
  for (const l of lines) {
    if (y - l.gap < MARGIN) {
      pages.push(ops.join("\n"));
      ops = [];
      y = H - MARGIN;
    }
    y -= l.gap;
    if (l.text) ops.push(`BT /${l.bold ? "F2" : "F1"} ${l.size} Tf ${MARGIN} ${y.toFixed(1)} Td (${esc(l.text)}) Tj ET`);
  }
  pages.push(ops.join("\n"));

  // Objects: 1 catalog, 2 pages, 3 font, 4 bold font, then (page, content) pairs.
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ");
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  pages.forEach((content, i) => {
    objs.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
    );
    objs.push(`<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`);
  });

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, "latin1"));
}
