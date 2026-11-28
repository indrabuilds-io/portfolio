import "server-only";
import { createAuth } from "@p10/core/auth.ts";
import { migrations } from "./schema.ts";
import { seedDemo } from "./seed.ts";
import { cleanupDemoFiles } from "./collab.ts";

export const auth = createAuth({ app: "teamboard", migrations, seedDemo, cleanupDemo: cleanupDemoFiles });
