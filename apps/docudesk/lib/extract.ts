import "server-only";

export const MAX_BYTES = 4 * 1024 * 1024; // hosting functions accept ~4.5 MB per request
export const ACCEPT = ".pdf,.docx,.txt,.md,.csv";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
import { docxText } from "./docx.ts";

export type Extracted = { mime: string; pages: string[] };

const isPdf = (b: Uint8Array) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; // %PDF

/** Reads the text out of an uploaded file. The file type is checked from its bytes, not its name. */
export async function extractText(fileName: string, bytes: Uint8Array): Promise<Extracted | { error: string }> {
  if (bytes.byteLength === 0) return { error: "That file is empty." };
  if (bytes.byteLength > MAX_BYTES) return { error: "Files can be up to 4 MB." };
  const ext = fileName.toLowerCase().split(".").pop() ?? "";

  if (isPdf(bytes)) {
    try {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const doc = await getDocumentProxy(new Uint8Array(bytes));
      const { text } = await pdfText(doc, { mergePages: false });
      return { mime: "application/pdf", pages: text.map(clean) };
    } catch {
      return { error: "This PDF could not be read. It may be damaged or password-protected." };
    }
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    // A ZIP file: only Word documents are accepted, and only if their text can really be read.
    if (ext !== "docx") return { error: "Please upload a PDF, Word (DOCX), TXT, MD or CSV file." };
    const text = docxText(bytes);
    if (text === null) return { error: "This Word file could not be read. It may be damaged or password-protected." };
    return { mime: DOCX_MIME, pages: [clean(text)] };
  }
  if (["txt", "md", "csv"].includes(ext)) {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    if (text.includes("\u0000")) return { error: "This does not look like a text file." };
    const mime = ext === "md" ? "text/markdown" : ext === "csv" ? "text/csv" : "text/plain";
    return { mime, pages: [clean(text)] };
  }
  return { error: "Please upload a PDF, Word (DOCX), TXT, MD or CSV file." };
}

function clean(s: string) {
  return s.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Splits page text into ~900-character passages on paragraph/sentence boundaries. */
export function chunkPages(pages: string[], size = 900): { page: number; body: string }[] {
  const out: { page: number; body: string }[] = [];
  pages.forEach((text, i) => {
    const parts = text.split(/\n\s*\n|(?<=[.!?])\s+(?=[A-Z])/).map((p) => p.trim()).filter(Boolean);
    let cur = "";
    for (const p of parts) {
      if (cur && cur.length + p.length + 1 > size) {
        out.push({ page: i + 1, body: cur });
        cur = "";
      }
      cur = cur ? `${cur}\n${p}` : p;
      while (cur.length > size * 1.5) {
        out.push({ page: i + 1, body: cur.slice(0, size) });
        cur = cur.slice(size);
      }
    }
    if (cur) out.push({ page: i + 1, body: cur });
  });
  return out;
}

export function titleFromFileName(name: string) {
  return (
    name
      .replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || "Untitled"
  );
}
