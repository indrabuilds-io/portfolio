// Makes the small app previews for "More apps like this" on every landing page: one preview per app (its landing
// picture, cropped past the sidebar and the demo notice), copied into apps/<app>/public/suite/<other>.webp of every
// other app (and all of them into apps/home), because each app's Content Security Policy only allows its own images. Re-run after landing pictures change.
// Usage: node scripts/make-suite-thumbs.mjs
import sharp from "sharp";
import { readdirSync, existsSync, mkdirSync, statSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apps = readdirSync(path.join(root, "apps")).filter((a) => a !== "home" && existsSync(path.join(root, "apps", a, "public", "shot-light.png")));
const thumbs = new Map();
for (const app of apps) {
  const src = path.join(root, "apps", app, "public", "shot-light.png");
  const { width = 2160, height = 1350 } = await sharp(src).metadata();
  const left = Math.round(width * 0.165); // the app sidebar
  const top = Math.round(height * 0.068); // the "Private demo" notice bar
  const w = width - left;
  const h = Math.min(Math.round(w * 0.66), height - top);
  thumbs.set(app, await sharp(src).extract({ left, top, width: w, height: h }).resize(720).webp({ quality: 78 }).toBuffer());
}
// The portfolio home page shows every app, so it gets all of them.
for (const app of [...apps, "home"]) {
  const dir = path.join(root, "apps", app, "public", "suite");
  mkdirSync(dir, { recursive: true });
  for (const [other, buf] of thumbs) if (other !== app) await sharp(buf).toFile(path.join(dir, `${other}.webp`));
  // An older single-file preview (thumb.webp) is no longer used.
  rmSync(path.join(root, "apps", app, "public", "thumb.webp"), { force: true });
}
for (const [app, buf] of thumbs) console.log(app, Math.round(buf.length / 1024), "KB");
console.log("copied into", apps.length, "apps:", statSync(path.join(root, "apps", apps[0], "public", "suite")).isDirectory());
