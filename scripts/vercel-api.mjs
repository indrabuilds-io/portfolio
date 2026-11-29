// Tiny Vercel API helper. Reads VERCEL_TOKEN from .env.live and never prints it.
// Usage: node scripts/vercel-api.mjs GET /v2/user
import { liveEnv } from "./netlify-api.mjs";

export async function vercel(method, path, body, tries = 0) {
  const res = await fetch(`https://api.vercel.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${liveEnv().VERCEL_TOKEN}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (res.status === 429 && tries < 6) {
    console.log("  (Vercel asks us to slow down - waiting 30 s)");
    await new Promise((r) => setTimeout(r, 30_000));
    return vercel(method, path, body, tries + 1);
  }
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${typeof data === "string" ? data : JSON.stringify(data)}`);
  return data;
}

if (process.argv[1]?.endsWith("vercel-api.mjs")) {
  const [method, path, body] = process.argv.slice(2);
  console.log(JSON.stringify(await vercel(method, path, body && JSON.parse(body)), null, 2));
}
