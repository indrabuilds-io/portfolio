import { describe, expect, it } from "vitest";
import { countSteps, countUnit, parseTables, routeOf } from "../lib/facts-parse.ts";

describe("facts from code", () => {
  it("reads tables and columns from migrations, including later additions", () => {
    const sql = `
      create table iv_lines (
        id uuid primary key default gen_random_uuid(),
        qty numeric(10,2) not null check (qty > 0), -- hours can be 1.5
        tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
        unique (invoice_id, position)
      );
      create table if not exists dc_recipes (id uuid, steps jsonb not null default '[]');
      alter table iv_lines add column note text not null default '';
      alter table dc_recipes add column if not exists name text;
    `;
    expect(parseTables(sql)).toEqual([
      { name: "iv_lines", columns: ["id", "qty", "tax_rate", "note"] },
      { name: "dc_recipes", columns: ["id", "steps", "name"] },
    ]);
  });
  it("counts browser steps and unit tests", () => {
    expect(countSteps('await step("a", async () => {});\nawait step(`b`, f);\nconst step = 1;')).toBe(2);
    expect(countUnit(['it("x", () => {});\n  it(`y`, () => {});', 'describe("z", () => { it(\'w\', f) })'])).toBe(3);
  });
  it("turns file paths into routes", () => {
    expect(routeOf("app/page.tsx")).toBe("/");
    expect(routeOf("app/(auth)/login/page.tsx")).toBe("/login");
    expect(routeOf("app\\app\\f\\[id]\\page.tsx")).toBe("/app/f/:id");
    expect(routeOf("app/api/report/[id]/route.ts")).toBe("/api/report/:id");
  });
});

import { parseActions } from "../lib/facts-parse.ts";
describe("server action reference", () => {
  it("reads names, sections and who may call each action", () => {
    const src = `"use server";
// ---------- Sign-in ----------
export async function signInAction() { return auth.signIn(); }
// ---------- Tickets ----------
export async function replyAction(fd) {
  const s = await auth.requireEditor();
}
export async function readAction() { const s = await auth.requireSession(); }
const me = async () => { const s = await auth.requireEditor(); return s; };
export async function viaHelperAction() { const s = await me(); }`;
    expect(parseActions(src)).toEqual([
      { name: "signInAction", section: "Sign-in", access: "public" },
      { name: "replyAction", section: "Tickets", access: "editor" },
      { name: "readAction", section: "Tickets", access: "member" },
      { name: "viaHelperAction", section: "Tickets", access: "editor" },
    ]);
  });
});
