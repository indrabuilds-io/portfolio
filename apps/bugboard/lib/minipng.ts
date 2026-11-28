import { deflateSync } from "node:zlib";

/**
 * Tiny PNG writer for the demo "design mockups" (no image library needed).
 * Draws a soft gradient background with a few rounded panels, like a website mockup.
 */
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

type RGB = [number, number, number];
type Rect = { x: number; y: number; w: number; h: number; color: RGB; r?: number };

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** `mark`: a red ring around the broken part, like a bug-report screenshot. Variant 2+ adds an overflowing block. */
export function mockupPng(accent: string, variant = 0, mark?: { x: number; y: number; r: number }, w = 640, h = 400): Uint8Array {
  const a = hex(accent);
  const light: RGB = [248, 249, 252];
  const rects: Rect[] = [
    { x: 0, y: 0, w, h: 44, color: [255, 255, 255] },
    { x: 24, y: 14, w: 90, h: 16, color: a, r: 6 },
    { x: w - 130, y: 12, w: 100, h: 20, color: a, r: 10 },
    { x: 40, y: 80, w: variant % 2 ? 300 : 360, h: 28, color: [30, 34, 48], r: 6 },
    { x: 40, y: 120, w: 260, h: 14, color: [150, 156, 172], r: 5 },
    { x: 40, y: 142, w: 220, h: 14, color: [150, 156, 172], r: 5 },
    { x: 40, y: 178, w: 120, h: 34, color: a, r: 12 },
    { x: w - 260, y: 70, w: 220, h: 160, color: [255, 255, 255], r: 16 },
    { x: w - 240, y: 90, w: 180, h: 90, color: [a[0] * 0.3 + 178, a[1] * 0.3 + 178, a[2] * 0.3 + 178].map(Math.round) as RGB, r: 10 },
    ...[0, 1, 2].map((i) => ({ x: 40 + i * 196, y: 260, w: 176, h: 110, color: [255, 255, 255] as RGB, r: 14 })),
    ...[0, 1, 2].map((i) => ({ x: 56 + i * 196, y: 276, w: 34, h: 34, color: a, r: 10 })),
    // variant 2+: one card overflows its box (the "bug" in the screenshot)
    ...(variant >= 2 ? [{ x: 410, y: 300, w: 230, h: 60, color: [205, 209, 220] as RGB, r: 6 }] : []),
  ];
  const inside = (x: number, y: number, rc: Rect) => {
    if (x < rc.x || y < rc.y || x >= rc.x + rc.w || y >= rc.y + rc.h) return false;
    const r = rc.r ?? 0;
    const cx = x < rc.x + r ? rc.x + r : x > rc.x + rc.w - r ? rc.x + rc.w - r : x;
    const cy = y < rc.y + r ? rc.y + r : y > rc.y + rc.h - r ? rc.y + rc.h - r : y;
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const t = (x / w + y / h) / 2;
      let c: RGB = [
        Math.round(light[0] * (1 - t * 0.12) + a[0] * t * 0.12),
        Math.round(light[1] * (1 - t * 0.12) + a[1] * t * 0.12),
        Math.round(light[2] * (1 - t * 0.12) + a[2] * t * 0.12),
      ];
      for (const rc of rects) if (inside(x, y, rc)) c = rc.color;
      if (mark) {
        const d = Math.sqrt((x - mark.x) ** 2 + (y - mark.y) ** 2);
        if (d > mark.r - 3 && d < mark.r + 1) c = [220, 38, 38];
      }
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = c[0];
      raw[o + 1] = c[1];
      raw[o + 2] = c[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}
