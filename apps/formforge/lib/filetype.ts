/**
 * Files people attach to a form. The type is decided by the file's first bytes, never by its name or the browser.
 * SVG and HTML are refused because they can run scripts.
 */
export const MAX_FILE_BYTES = 4 * 1024 * 1024; // hosting functions accept about 4.5 MB per request

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

export function detectUpload(name: string, b: Uint8Array): { mime: string } | { error: string } {
  if (b.byteLength === 0) return { error: "That file is empty." };
  if (b.byteLength > MAX_FILE_BYTES) return { error: "Files can be up to 4 MB." };
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (starts(b, [0x25, 0x50, 0x44, 0x46])) return { mime: "application/pdf" };
  if (starts(b, [0x89, 0x50, 0x4e, 0x47])) return { mime: "image/png" };
  if (starts(b, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg" };
  if (starts(b, [0x47, 0x49, 0x46, 0x38])) return { mime: "image/gif" };
  if (starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b, [0x57, 0x45, 0x42, 0x50], 8)) return { mime: "image/webp" };
  if (starts(b, [0x50, 0x4b, 0x03, 0x04]) && ext === "docx") return { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  if (["txt", "csv"].includes(ext)) {
    const head = new TextDecoder().decode(b.subarray(0, 4096));
    if (head.includes("\u0000") || /<\s*(script|html|svg)/i.test(head)) return { error: "This does not look like a plain text file." };
    return { mime: ext === "csv" ? "text/csv" : "text/plain" };
  }
  return { error: "Please attach a PDF, an image (PNG, JPG, GIF, WebP), a Word file (.docx) or a text file." };
}

export function safeName(name: string) {
  return name.replace(/[^\w.\- ()]/g, "_").replace(/^\.+/, "").slice(0, 120) || "file";
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
