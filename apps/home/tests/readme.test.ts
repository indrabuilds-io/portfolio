import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { products } from "../lib/products.ts";
import { caseStudies } from "../lib/case-studies.ts";
import { readmeNotes } from "../lib/readme-notes.ts";
import { mermaidEr, parentOf, relations, renderAppReadme, renderHomeReadme, renderRootReadme } from "../lib/readme.ts";
import rawFacts from "../lib/facts.json" with { type: "json" };

// The JSON infers plain strings; the renderer wants the parsed types (access levels).
const facts = rawFacts as unknown as Parameters<typeof renderRootReadme>[1];

const root = path.join(import.meta.dirname, "..", "..", "..");
const tables = [
  { name: "dd_documents", columns: ["id", "workspace_id", "folder_id", "uploaded_by"] },
  { name: "dd_folders", columns: ["id", "workspace_id"] },
  { name: "dd_chunks", columns: ["id", "document_id", "workspace_id"] },
  { name: "bb_categories", columns: ["id", "workspace_id"] },
  { name: "bb_bugs", columns: ["id", "category_id"] },
  { name: "dd_loose", columns: ["id"] },
];

describe("README generator", () => {
  it("finds the table a *_id column points at, including plurals", () => {
    expect(parentOf("document_id", tables, "dd_chunks")).toBe("dd_documents");
    expect(parentOf("category_id", tables, "bb_bugs")).toBe("bb_categories");
    expect(parentOf("workspace_id", tables, "dd_folders")).toBe("core_workspaces");
    expect(parentOf("uploaded_by", tables, "dd_documents")).toBeNull();
    expect(parentOf("id", tables, "dd_documents")).toBeNull();
  });
  it("hangs a table off the workspace only when it has no other parent", () => {
    const r = relations(tables);
    expect(r).toContainEqual({ parent: "dd_documents", child: "dd_chunks", column: "document_id" });
    expect(r).toContainEqual({ parent: "core_workspaces", child: "dd_folders", column: "workspace_id" });
    expect(r.filter((x) => x.child === "dd_chunks")).toHaveLength(1);
    expect(mermaidEr(tables)).toMatch(/^\s+dd_loose$/m);
  });
  it("every app has notes, a README that is up to date, and lists all its tables and screens", () => {
    for (const p of products) {
      const f = facts.apps[p.slug]!;
      expect(readmeNotes[p.slug], p.slug).toBeDefined();
      const md = renderAppReadme(p, f, readmeNotes[p.slug]!, caseStudies.find((c) => c.slug === p.slug));
      const file = path.join(root, "apps", p.slug, "README.md");
      expect(existsSync(file), `${p.slug}: run node scripts/readmes.mjs`).toBe(true);
      expect(readFileSync(file, "utf8").replace(/\r\n/g, "\n"), `${p.slug} README is stale: run node scripts/readmes.mjs`).toBe(md);
      for (const t of f.tables) expect(md).toContain(`\`${t.name}\``);
      for (const pg of [...f.pages, ...f.api]) expect(md).toContain(`\`${pg}\``);
      for (const h of ["## Run it locally", "## Environment variables", "## Database", "## Tests", "## Security", "## Known limits", "## Roadmap", "## Changelog"]) expect(md).toContain(h);
    }
  });
  it("the root README is up to date", () => {
    const md = readFileSync(path.join(root, "README.md"), "utf8").replace(/\r\n/g, "\n");
    expect(md).toBe(renderRootReadme(products, facts));
  });
  it("the site README is up to date and each app's version matches its changelog", () => {
    expect(readFileSync(path.join(root, "apps", "home", "README.md"), "utf8").replace(/\r\n/g, "\n")).toBe(renderHomeReadme(products, facts.totals));
    for (const p of products) {
      const pkg = JSON.parse(readFileSync(path.join(root, "apps", p.slug, "package.json"), "utf8"));
      expect(pkg.version, `${p.slug}: run node scripts/readmes.mjs`).toBe(`${readmeNotes[p.slug]!.changelog[0]!.version}.0`);
    }
  });
});
