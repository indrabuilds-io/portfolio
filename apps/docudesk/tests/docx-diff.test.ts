import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { diffLines, diffStats } from "../lib/diff.ts";
import { docxText } from "../lib/docx.ts";

/** Builds a minimal .docx (a ZIP with word/document.xml), compressed like Word does. */
function makeDocx(bodyXml: string, compress = true) {
  const name = Buffer.from("word/document.xml");
  const raw = Buffer.from(`<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${bodyXml}</w:body></w:document>`);
  const data = compress ? deflateRawSync(raw) : raw;
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(compress ? 8 : 0, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(compress ? 8 : 0, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(raw.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  const centralStart = local.length + name.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(centralStart, 16);
  return new Uint8Array(Buffer.concat([local, name, data, central, name, end]));
}

const p = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;

describe("reading Word files", () => {
  it("reads paragraphs, joins runs and decodes special characters", () => {
    const docx = makeDocx(p("Statement of work") + `<w:p><w:r><w:t xml:space="preserve">Fee: 12,000 </w:t></w:r><w:r><w:t>USD &amp; travel</w:t></w:r></w:p>`);
    expect(docxText(docx)).toBe("Statement of work\nFee: 12,000 USD & travel");
  });
  it("reads tables as rows with cells separated by |", () => {
    const row = (a: string, b: string) => `<w:tr><w:tc>${p(a)}</w:tc><w:tc>${p(b)}</w:tc></w:tr>`;
    const docx = makeDocx(p("Prices") + `<w:tbl>${row("Plan", "Price")}${row("Team", "12 USD")}</w:tbl>`, false);
    expect(docxText(docx)).toBe("Prices\nPlan | Price\nTeam | 12 USD");
  });
  it("returns null for files that are not Word documents", () => {
    expect(docxText(new TextEncoder().encode("not a zip at all"))).toBeNull();
  });
});

describe("comparing two texts", () => {
  it("marks added, removed and unchanged lines in order", () => {
    const before = "Title\nHotel limit 180 USD\nMeals 60 USD\nSubmit within 30 days";
    const after = "Title\nHotel limit 220 USD\nMeals 60 USD\nSubmit within 30 days\nApproval above 500 USD";
    const d = diffLines(before, after);
    expect(d).toEqual([
      { kind: "same", text: "Title" },
      { kind: "removed", text: "Hotel limit 180 USD" },
      { kind: "added", text: "Hotel limit 220 USD" },
      { kind: "same", text: "Meals 60 USD" },
      { kind: "same", text: "Submit within 30 days" },
      { kind: "added", text: "Approval above 500 USD" },
    ]);
    expect(diffStats(d)).toEqual({ added: 2, removed: 1, same: 3 });
  });
  it("ignores where a PDF wrapped a sentence; compares sentences", () => {
    const v1 = "Book flights 14 days ahead. Economy class is standard for\nall flights.\nHotel limits\nHotels cost 180 USD.";
    const v2 = "Book flights 14 days ahead. Economy class is standard\nfor all flights.\nHotel limits\nHotels cost 220 USD.";
    expect(diffLines(v1, v2).filter((l) => l.kind !== "same")).toEqual([
      { kind: "removed", text: "Hotels cost 180 USD." },
      { kind: "added", text: "Hotels cost 220 USD." },
    ]);
  });
  it("handles identical and empty texts", () => {
    expect(diffStats(diffLines("Alpha\nBeta", "Alpha\nBeta"))).toEqual({ added: 0, removed: 0, same: 2 });
    expect(diffLines("", "new")).toEqual([{ kind: "added", text: "new" }]);
  });
});
