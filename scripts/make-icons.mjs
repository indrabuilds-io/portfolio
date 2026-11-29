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
    // The portfolio's "Pearl" mark (owner's pick, logo 02): pearl-white tile, graphite bracketed-serif "I",
    // drawn as a path so it needs no font. Also used by the page's avatar mark (home.css .me-avatar -> /icon.svg).
    // Two iOS-style variants that swap with the theme so the mark always contrasts with the page:
    //   light page -> "onyx" (dark tile, white I); dark page -> "pearl" (white tile, graphite I).
    const I = "M22.5 15.5H41.5V17.8C38.4 18 35.9 18.7 35.2 20.9V43.1C35.9 45.3 38.4 46 41.5 46.2V48.5H22.5V46.2C25.6 46 28.1 45.3 28.8 43.1V20.9C28.1 18.7 25.6 18 22.5 17.8Z";
    const defs = `<linearGradient id="pearl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e6e6eb"/></linearGradient>
    <linearGradient id="ink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3a40"/><stop offset="1" stop-color="#1d1d21"/></linearGradient>
    <linearGradient id="onyx" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3b41"/><stop offset="1" stop-color="#0f0f12"/></linearGradient>
    <linearGradient id="snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dcdce2"/></linearGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
    const pearl = `<g class="pearl"><rect width="64" height="64" rx="14.3" fill="url(#pearl)"/><rect x=".5" y=".5" width="63" height="63" rx="13.8" fill="none" stroke="#000" stroke-opacity=".08"/><path fill="url(#ink)" d="${I}"/></g>`;
    const onyx = `<g class="onyx"><rect width="64" height="64" rx="14.3" fill="url(#onyx)"/><rect width="64" height="64" rx="14.3" fill="url(#sheen)"/><rect x=".5" y=".5" width="63" height="63" rx="13.8" fill="none" stroke="#fff" stroke-opacity=".1"/><path fill="url(#snow)" d="${I}"/></g>`;
    const svgOf = (body, style = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${style}
  <defs>
    ${defs}
  </defs>
  ${body}
</svg>
`;
    writeFileSync(path.join(root, "apps", app, "public", "mark-pearl.svg"), svgOf(pearl));
    writeFileSync(path.join(root, "apps", app, "public", "mark-onyx.svg"), svgOf(onyx));
    // Tab icon follows the browser's own light/dark setting.
    writeFileSync(path.join(root, "apps", app, "app", "icon.svg"), svgOf(`${onyx}\n  ${pearl}`,
      `\n  <style>.pearl{display:none}@media (prefers-color-scheme: dark){.pearl{display:inline}.onyx{display:none}}</style>`));
    console.log(`✓ ${app.padEnd(12)} onyx (light) / pearl (dark)`);
    continue;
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
