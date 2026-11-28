/**
 * Small PDF writer for invoices: text (regular/bold), filled boxes, lines, right-aligned numbers.
 * Uses the built-in Helvetica fonts, so no font files are needed. A4 page, points (1/72 inch).
 */

// Helvetica character widths (per 1000 units) for ASCII 32–126, from the standard font metrics.
const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722,
  667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556,
  333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];

export function textWidth(s: string, size: number, bold = false) {
  let w = 0;
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    w += c >= 32 && c <= 126 ? W[c - 32]! : 556;
  }
  return (w * size * (bold ? 1.06 : 1)) / 1000;
}

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
// Only characters Helvetica/WinAnsi can show; others become "?". Escapes PDF string syntax.
const esc = (s: string) =>
  s.normalize("NFC").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/€/g, "EUR ").replace(/₹/g, "INR ")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?").replace(/([\\()])/g, "\\$1");

export class PdfPage {
  readonly width = 595;
  readonly height = 842;
  private ops: string[] = [];

  /** y is measured from the top of the page (easier to lay out). */
  text(s: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: string; align?: "left" | "right" | "center" } = {}) {
    const size = o.size ?? 10;
    const w = textWidth(s, size, o.bold);
    const left = o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
    const [r, g, b] = hex(o.color ?? "#1f2330");
    this.ops.push(`BT ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg /${o.bold ? "F2" : "F1"} ${size} Tf ${left.toFixed(1)} ${(this.height - y).toFixed(1)} Td (${esc(s)}) Tj ET`);
    return w;
  }

  /** Wraps text to a width; returns the lines used. */
  wrap(s: string, x: number, y: number, maxW: number, o: { size?: number; bold?: boolean; color?: string; leading?: number } = {}) {
    const size = o.size ?? 10;
    const lines: string[] = [];
    for (const para of s.split("\n")) {
      let cur = "";
      for (const word of para.split(/\s+/)) {
        const next = cur ? `${cur} ${word}` : word;
        if (textWidth(next, size, o.bold) > maxW && cur) {
          lines.push(cur);
          cur = word;
        } else cur = next;
      }
      lines.push(cur);
    }
    lines.forEach((l, i) => this.text(l, x, y + i * (o.leading ?? size * 1.4), o));
    return lines.length;
  }

  rect(x: number, y: number, w: number, h: number, color: string) {
    const [r, g, b] = hex(color);
    this.ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg ${x} ${(this.height - y - h).toFixed(1)} ${w} ${h} re f`);
  }

  line(x1: number, y: number, x2: number, color = "#e4e7ef", width = 0.8) {
    const [r, g, b] = hex(color);
    this.ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG ${width} w ${x1} ${(this.height - y).toFixed(1)} m ${x2} ${(this.height - y).toFixed(1)} l S`);
  }

  content() {
    return this.ops.join("\n");
  }
}

export function buildPdf(pages: PdfPage[], title: string): Uint8Array {
  const objs: string[] = [];
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  objs.push(`<< /Title (${esc(title)}) /Producer (InvoiceFlow) >>`);
  pages.forEach((p, i) => {
    const content = p.content();
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.width} ${p.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}
