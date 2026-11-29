// Tiny Netlify API helper. Reads NETLIFY_TOKEN from .env.live and never prints it.
// Usage: node scripts/netlify-api.mjs GET /user
//        node scripts/netlify-api.mjs POST /sites '{"name":"x"}'
import { readFileSync } from "node:fs";

export function liveEnv() {
  return Object.fromEntries(
    readFileSync(new URL("../.env.live", import.meta.url), "utf8")
      .split(/\r?\n/)
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
  );
}

export async function netlify(method, path, body, tries = 0) {
  const res = await fetch(`https://api.netlify.com/api/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${liveEnv().NETLIFY_TOKEN}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (res.status === 429 && tries < 8) {
    console.log("  (Netlify asks us to slow down - waiting 60 s)");
    await new Promise((r) => setTimeout(r, 60_000));
    return netlify(method, path, body, tries + 1);
  }
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${typeof data === "string" ? data : JSON.stringify(data)}`);
  return data;
}

if (process.argv[1]?.endsWith("netlify-api.mjs")) {
  const [method, path, body] = process.argv.slice(2);
  const out = await netlify(method, path, body);
  console.log(JSON.stringify(out, null, 2));
}
