import "server-only";
import { createAuth } from "@p10/core/auth.ts";
import { migrations } from "./schema.ts";
import { seedDemo } from "./seed.ts";

export const auth = createAuth({ app: "invoiceflow", migrations, seedDemo });
