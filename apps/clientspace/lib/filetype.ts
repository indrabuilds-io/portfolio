import "server-only";

export const MAX_BYTES = 4 * 1024 * 1024; // hosting functions accept ~4.5 MB per request
export const ACCEPT = ".pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.csv,.docx,.xlsx,.pptx,.zip";

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** Works out the real file type from its first bytes. SVG and HTML are refused on purpose (they can run scripts). */
export function detectType(name: string, b: Uint8Array): { mime: string; kind: "image" | "pdf" | "doc" | "text" } | { error: string } {
  if (b.byteLength === 0) return { error: "That file is empty." };
  if (b.byteLength > MAX_BYTES) return { error: "Files can be up to 4 MB." };
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (starts(b, [0x25, 0x50, 0x44, 0x46])) return { mime: "application/pdf", kind: "pdf" };
  if (starts(b, [0x89, 0x50, 0x4e, 0x47])) return { mime: "image/png", kind: "image" };
  if (starts(b, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg", kind: "image" };
  if (starts(b, [0x47, 0x49, 0x46, 0x38])) return { mime: "image/gif", kind: "image" };
  if (starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b, [0x57, 0x45, 0x42, 0x50], 8)) return { mime: "image/webp", kind: "image" };
  if (starts(b, [0x50, 0x4b, 0x03, 0x04])) {
    const office: Record<string, string> = {
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      zip: "application/zip",
    };
    if (office[ext]) return { mime: office[ext]!, kind: "doc" };
    return { error: "Please upload a PDF, image, Office file, ZIP, TXT or CSV." };
  }
  if (["txt", "csv"].includes(ext)) {
    const head = new TextDecoder().decode(b.subarray(0, 2048));
    if (head.includes("\u0000") || /<\s*(script|html|svg)/i.test(head)) return { error: "This does not look like a plain text file." };
    return { mime: ext === "csv" ? "text/csv" : "text/plain", kind: "text" };
  }
  return { error: "Please upload a PDF, image, Office file, ZIP, TXT or CSV." };
}

export function safeName(name: string) {
  return name.replace(/[^\w.\- ()]/g, "_").replace(/^\.+/, "").slice(0, 120) || "file";
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
