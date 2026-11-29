// Writes each app's browser-tab icon (apps/<app>/app/icon.svg) from its brand: accent colour + its header icon.
// Next.js serves app/icon.svg as the favicon automatically. Re-run after changing a brand colour or icon.
// Usage: node scripts/make-icons.mjs
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const iconSrc = readFileSync(path.join(root, "packages/core/src/ui/icons.tsx"), "utf8");
const PATHS = Object.fromEntries([...iconSrc.matchAll(/^\s{2}(\w+): "([^"]+)",?$/gm)].map((m) => [m[1], m[2]]));

const tile = (accent, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="16" fill="${accent}"/>
  ${inner}
</svg>
`;

for (const app of readdirSync(path.join(root, "apps"))) {
  let accent;
  let inner;
  if (app === "home") {
    // The portfolio: a bold "I" (Indra), drawn as shapes so it needs no font.
    accent = "#4f46e5";
    inner = `<path fill="#fff" d="M22 15h20v7h-6.5v20H42v7H22v-7h6.5V22H22z"/>`;
  } else {
    const brandFile = path.join(root, "apps", app, "lib", "brand.ts");
    if (!existsSync(brandFile)) continue;
    const src = readFileSync(brandFile, "utf8").split("export const nav")[0];
    const icon = src.match(/icon: "(\w+)"/)?.[1];
    accent = src.match(/accent: "(#[0-9a-fA-F]{6})"/)?.[1];
    if (!icon || !accent || !PATHS[icon]) throw new Error(`${app}: brand icon/accent not found (${icon}, ${accent})`);
    // The 24px stroke icon, scaled to fill the middle of the tile.
    inner = `<g transform="translate(14 14) scale(1.5)" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${PATHS[icon]}"/></g>`;
  }
  writeFileSync(path.join(root, "apps", app, "app", "icon.svg"), tile(accent, inner));
  console.log(`✓ ${app.padEnd(12)} ${accent}`);
}
