// Starts one app for local development:
//   1. a local Postgres (PGlite) saved in .data/<app>/pg
//   2. `next dev` for the app, with DATABASE_URL pointing at it.
// Usage (from an app folder): node ../../scripts/dev.mjs <app> <port>
// Use `--prod` to run `next start` on an existing build instead of `next dev`.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const [app, portArg, mode] = process.argv.slice(2);
if (!app || !portArg) {
  console.error("usage: node scripts/dev.mjs <app> <port> [--prod]");
  process.exit(1);
}
const port = Number(portArg);
const dbPort = port + 1000;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, ".data", app);
mkdirSync(dataDir, { recursive: true });

const db = await PGlite.create(path.join(dataDir, "pg"));
const server = new PGLiteSocketServer({ db, port: dbPort, host: "127.0.0.1", maxConnections: 4 });
await server.start();
console.log(`[${app}] local Postgres on 127.0.0.1:${dbPort}`);

const env = {
  ...process.env,
  DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${dbPort}/postgres`,
  P10_DATA_DIR: dataDir,
};
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
const args = mode === "--prod" ? ["start", "-p", String(port)] : ["dev", "-p", String(port)];
const child = spawn(process.execPath, [nextBin, ...args], { env, stdio: "inherit" });

const stop = async () => {
  child.kill();
  await server.stop().catch(() => {});
  await db.close().catch(() => {});
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", (code) => {
  void server.stop().finally(() => process.exit(code ?? 0));
});
