import "server-only";
import { headers } from "next/headers";

/**
 * Small in-memory rate limiter for public forms (per server instance).
 * Good enough to stop casual spam on a free plan; a shared store would be needed at scale.
 */
const g = globalThis as unknown as { __p10hits?: Map<string, number[]> };

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim();
}

export function allow(key: string, max: number, windowMs: number): boolean {
  g.__p10hits ??= new Map();
  const now = Date.now();
  const hits = (g.__p10hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    g.__p10hits.set(key, hits);
    return false;
  }
  hits.push(now);
  g.__p10hits.set(key, hits);
  if (g.__p10hits.size > 5000) g.__p10hits.clear();
  return true;
}
