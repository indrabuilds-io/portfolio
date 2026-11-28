import "server-only";
import { createAuth } from "@p10/core/auth.ts";
import { sql } from "@p10/core/db.ts";
import { storage } from "@p10/core/storage.ts";
import { migrations } from "./schema.ts";
import { seedDemo } from "./seed.ts";

export const auth = createAuth({
  app: "formforge",
  migrations,
  seedDemo,
  /** Removes the stored files of these workspaces (expired demos, deleted accounts); the rows go with the workspace. */
  async cleanupDemo(workspaceIds) {
    const rows = await sql()`select storage_key from ff_files where workspace_id = any(${workspaceIds}::uuid[])`;
    const store = storage("formforge");
    for (const r of rows) await store.remove(r.storage_key as string).catch(() => {});
  },
});
