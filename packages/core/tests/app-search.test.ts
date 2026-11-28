import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { CORE_MIGRATIONS } from "../src/core-migrations.ts";
import { likePattern, type SearchSource } from "../src/search-types.ts";
import { createdAfterStart, visitsToMark, type OnboardingStep } from "../src/onboarding-types.ts";
import { isEventName, pathShape } from "../src/usage-rules.ts";

const APPS = ["docudesk", "helpdesk", "teamboard", "clientspace", "bookflow", "stockpilot", "dataclean", "invoiceflow", "bugboard", "formforge", "outreachos"];

describe("Ctrl+K search sources match each app's real schema", () => {
  for (const app of APPS) {
    it(app, async () => {
      const { migrations } = await import(`../../../apps/${app}/lib/schema.ts`);
      const { SEARCH } = (await import(`../../../apps/${app}/lib/search.ts`)) as { SEARCH: SearchSource[] };
      const db = await PGlite.create();
      for (const m of [...CORE_MIGRATIONS, ...migrations]) await db.exec(m.up);
      expect(SEARCH.length).toBeGreaterThan(0);
      for (const s of SEARCH) {
        expect(s.sql, `${app} ${s.group}: needs a limit`).toMatch(/\blimit \d+\s*$/i);
        expect(s.sql, `${app} ${s.group}: must be scoped to the workspace`).toMatch(/workspace_id = \$1/);
        const res = await db.query(s.sql, ["00000000-0000-0000-0000-000000000000", likePattern("ab")]);
        expect(res.fields.map((f) => f.name), `${app} ${s.group}`).toEqual(expect.arrayContaining(["id", "label", "sub"]));
        expect(s.href({ id: "x", label: "", sub: "", number: "1", project_id: "p", ref: "WEB-1" })).toMatch(/^\/app(\/|$)/);
      }
      // Getting-started checks (G2d) run on the same schema and answer "not done" for an empty workspace.
      const { ONBOARDING } = (await import(`../../../apps/${app}/lib/onboarding.ts`)) as { ONBOARDING: OnboardingStep[] };
      expect(ONBOARDING.length).toBe(3);
      const ws = (await db.query<{ id: string }>(`insert into core_workspaces (app, name) values ($1, 't') returning id`, [app])).rows[0]!.id;
      for (const st of ONBOARDING) {
        expect(st.href, `${app} ${st.id}`).toMatch(/^\/app(\/|$)/);
        expect(!!st.check !== !!st.visit, `${app} ${st.id}: exactly one of check / visit`).toBe(true);
        if (st.check) expect((await db.query<{ done: boolean }>(st.check, [ws])).rows[0]!.done, `${app} ${st.id}`).toBe(false);
      }
      await db.close();
    }, 60_000);
  }
});

describe("getting-started rules", () => {
  it("refuses identifiers that are not plain names", () => {
    expect(() => createdAfterStart("x; drop table y")).toThrow();
    expect(createdAfterStart("dd_documents")).toContain("r.created_at > w.created_at");
  });
  it("marks a visit step once, by path, ignoring the query string", () => {
    const steps: OnboardingStep[] = [{ id: "ask", title: "", text: "", href: "/app/ask", visit: /^\/app\/ask/ }, { id: "up", title: "", text: "", href: "/app", check: "x" }];
    expect(visitsToMark(steps, "/app/ask?q=1", new Set())).toEqual(["ask"]);
    expect(visitsToMark(steps, "/app/ask", new Set(["ask"]))).toEqual([]);
    expect(visitsToMark(steps, "/s/token", new Set())).toEqual([]);
    expect(visitsToMark(steps, 5, new Set())).toEqual([]);
  });
});

describe("search words and usage events", () => {
  it("escapes LIKE wildcards and ignores tiny searches", () => {
    expect(likePattern("  50%_off\\ ")).toBe("%50\\%\\_off\\\\%");
    expect(likePattern("a")).toBeNull();
    expect(likePattern(42)).toBeNull();
    expect(likePattern("x".repeat(200))!.length).toBe(82);
  });
  it("keeps only the shape of in-app screens, never ids or public links", () => {
    expect(pathShape("/app/doc/3f2a6c1e-1111-4222-8333-444455556666?tab=text")).toBe("/app/doc/:id");
    expect(pathShape("/app/b/WEB-12")).toBe("/app/b/:id");
    expect(pathShape("/app/t/1042")).toBe("/app/t/:id");
    expect(pathShape("/app/p/abc/report")).toBe("/app/p/abc/report");
    expect(pathShape("/s/secret-token-123456")).toBe("");
    expect(pathShape("/application")).toBe("");
    expect(pathShape(null)).toBe("");
  });
  it("accepts only known event names", () => {
    expect(isEventName("page_view")).toBe(true);
    expect(isEventName("drop table")).toBe(false);
  });
});
