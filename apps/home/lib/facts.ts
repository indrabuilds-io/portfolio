import data from "./facts.json";
import type { Table } from "./facts-parse.ts";

/** Facts read from the code by scripts/portfolio-facts.mjs (run it after changing an app). */
export type AppFacts = { tables: Table[]; pages: string[]; api: string[]; e2e: number; unit: number; unitFiles: number; lines: number };
export const facts = data as { generated: string; totals: { tables: number; pages: number; api: number; e2e: number; unit: number; lines: number }; apps: Record<string, AppFacts> };
export const factsDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${facts.generated}T00:00:00Z`));
