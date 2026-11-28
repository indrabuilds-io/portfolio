import "server-only";
import { createAuth } from "@p10/core/auth.ts";
import { sql } from "@p10/core/db.ts";
import { storage } from "@p10/core/storage.ts";
import { migrations } from "./schema.ts";
import { seedDemo } from "./seed.ts";

export const auth = createAuth({
  app: "clientspace",
  migrations,
  seedDemo,
  async cleanupDemo(workspaceIds) {
    const rows = await sql()`select storage_key from cs_files
      where workspace_id = any(${workspaceIds}::uuid[]) and storage_key not like 'seed/%'`;
    const store = storage("clientspace");
    for (const r of rows) await store.remove(r.storage_key as string);
  },
});
