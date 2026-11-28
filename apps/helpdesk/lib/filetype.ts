import "server-only";

export const MAX_BYTES = 4 * 1024 * 1024; // hosting functions accept ~4.5 MB per request
export const MAX_FILES = 6;

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/**
 * Works out the real file type from its first bytes (never trusts the name or the browser).
 * Screenshots (PNG, JPG, GIF, WebP), PDFs and plain-text logs. SVG and HTML are refused: they can run scripts.
 */
export function detectType(name: string, b: Uint8Array): { mime: string } | { error: string } {
  if (b.byteLength === 0) return { error: "That file is empty." };
  if (b.byteLength > MAX_BYTES) return { error: "Files can be up to 4 MB." };
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (starts(b, [0x89, 0x50, 0x4e, 0x47])) return { mime: "image/png" };
  if (starts(b, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg" };
  if (starts(b, [0x47, 0x49, 0x46, 0x38])) return { mime: "image/gif" };
  if (starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b, [0x57, 0x45, 0x42, 0x50], 8)) return { mime: "image/webp" };
  if (starts(b, [0x25, 0x50, 0x44, 0x46])) return { mime: "application/pdf" };
  if (["txt", "log", "json"].includes(ext)) {
    const head = new TextDecoder().decode(b.subarray(0, 4096));
    if (head.includes("\u0000") || /<\s*(script|html|svg)/i.test(head)) return { error: "This does not look like a plain text log." };
    return { mime: "text/plain" };
  }
  return { error: "Please attach a screenshot (PNG, JPG, GIF, WebP), a PDF or a text log." };
}

export function safeName(name: string) {
  return name.replace(/[^\w.\- ()]/g, "_").replace(/^\.+/, "").slice(0, 120) || "file";
}
