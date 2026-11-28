import { inflateRawSync } from "node:zlib";

/**
 * Reads the text of a .docx (Word) file with no library: a .docx is a ZIP archive, and the text is in
 * word/document.xml. Paragraphs become lines; tables become one line per row with cells separated by " | ".
 * Limits protect the server from "zip bombs": the XML may not unpack to more than 20 MB.
 */
const MAX_XML = 20 * 1024 * 1024;

function findEntry(zip: Buffer, wanted: string): Buffer | null {
  // The central directory lists every file; its end record is in the last 64 KB.
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) return null;
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  for (let i = 0; i < count && p + 46 <= zip.length; i++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) return null;
    const method = zip.readUInt16LE(p + 10);
    const compSize = zip.readUInt32LE(p + 20);
    const size = zip.readUInt32LE(p + 24);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const name = zip.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    if (name === wanted) {
      if (size > MAX_XML) throw new Error("too big");
      if (zip.readUInt32LE(local) !== 0x04034b50) return null;
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + compSize);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data, { maxOutputLength: MAX_XML });
      return null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

const decode = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

export function docxText(bytes: Uint8Array): string | null {
  let xml: Buffer | null;
  try {
    xml = findEntry(Buffer.from(bytes), "word/document.xml");
  } catch {
    return null;
  }
  if (!xml) return null;
  const doc = xml.toString("utf8");
  const lines: string[] = [];
  // Table rows first become one line; then plain paragraphs.
  const body = doc.replace(/<w:tr[ >][\s\S]*?<\/w:tr>/g, (row) => {
    const cells = [...row.matchAll(/<w:tc[ >][\s\S]*?<\/w:tc>/g)].map((c) => paraText(c[0]).trim());
    return `<w:p><w:r><w:t>${cells.join(" | ")}</w:t></w:r></w:p>`;
  });
  for (const p of body.matchAll(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)) lines.push(paraText(p[0]));
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function paraText(xml: string) {
  let out = "";
  for (const m of xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)) {
    if (m[0] === "<w:tab/>") out += "\t";
    else if (m[0] === "<w:br/>") out += "\n";
    else out += decode(m[1] ?? "");
  }
  return out;
}
