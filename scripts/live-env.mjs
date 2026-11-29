// Reads the private live values from .env.live (never committed; .gitignore blocks .env*).
import { readFileSync } from "node:fs";

export function liveEnv() {
  return Object.fromEntries(
    readFileSync(new URL("../.env.live", import.meta.url), "utf8")
      .split(/\r?\n/)
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
  );
}
