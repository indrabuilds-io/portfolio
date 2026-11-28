import { describe, expect, it } from "vitest";
import { applyRecipe, parseDate, parseNumber, suggest, titleCase, typeOf } from "../lib/clean.ts";
import { detectDelimiter, parseCsv, toCsv, toTable } from "../lib/csv.ts";
import { readXlsx, writeXlsx } from "../lib/xlsx.ts";

describe("csv", () => {
  it("handles quotes, commas and newlines inside cells", () => {
    expect(parseCsv('a,b\n"x, y","line1\nline2"\n"say ""hi""",3')).toEqual([["a", "b"], ["x, y", "line1\nline2"], ['say "hi"', "3"]]);
  });
  it("detects semicolon and tab files", () => {
    expect(detectDelimiter("a;b;c\n1;2;3\n4;5;6")).toBe(";");
    expect(detectDelimiter("a\tb\n1\t2")).toBe("\t");
  });
  it("names blank and repeated headers and pads short rows", () => {
    const t = toTable([["id", "", "id"], ["1"]]);
    expect(t.headers).toEqual(["id", "Column 2", "id (2)"]);
    expect(t.rows).toEqual([["1", "", ""]]);
  });
  it("blocks spreadsheet formulas on export", () => {
    expect(toCsv({ headers: ["x"], rows: [["=HYPERLINK(1)"], ["-5"]] })).toBe("x\r\n'=HYPERLINK(1)\r\n-5\r\n");
  });
});

describe("xlsx", () => {
  it("round-trips through our own writer and reader", () => {
    const bytes = writeXlsx(["Name", "Amount"], [["Ana & Co <ltd>", "12.5"], ["Bo", ""]]);
    expect(readXlsx(bytes)).toEqual([["Name", "Amount"], ["Ana & Co <ltd>", "12.5"], ["Bo", ""]]);
  });
});

describe("values", () => {
  it("parses messy numbers", () => {
    expect(parseNumber("$1,200.50")).toBe("1200.5");
    expect(parseNumber("(45)")).toBe("-45");
    expect(parseNumber("1.234,56", "comma")).toBe("1234.56");
    expect(parseNumber("12 %")).toBe("12");
    expect(parseNumber("abc")).toBeNull();
  });
  it("parses many date formats", () => {
    expect(parseDate("03/04/2025", "dmy")).toBe("2025-04-03");
    expect(parseDate("03/04/2025", "mdy")).toBe("2025-03-04");
    expect(parseDate("25/12/2024", "mdy")).toBe("2024-12-25"); // 25 cannot be a month
    expect(parseDate("3 Apr 2025")).toBe("2025-04-03");
    expect(parseDate("April 3rd, 2025")).toBe("2025-04-03");
    expect(parseDate("2025.4.3")).toBe("2025-04-03");
    expect(parseDate("31/02/2025")).toBeNull(); // no 31 February
  });
  it("title-cases names", () => {
    expect(titleCase("MARY-ANNE o'NEIL")).toBe("Mary-Anne O'Neil");
  });
  it("detects column types", () => {
    expect(typeOf(["a@b.co", "c@d.org", ""])).toBe("email");
    expect(typeOf(["$1,200", "300", "45.5"])).toBe("number");
    expect(typeOf(["2025-01-02", "3 Apr 2025"])).toBe("date");
  });
});

describe("recipe", () => {
  const original = toTable([
    ["Name", "Email", "Joined", "Spend"],
    ["  ana LOPEZ ", "ANA@x.com", "03/04/2025", "$1,200"],
    ["Ana Lopez", "ana@x.com", "2025-04-03", "1200"],
    ["", "", "", ""],
    ["Bo", "not-an-email", "3 Apr 2025", "(45)"],
  ]);

  it("cleans step by step and leaves the original untouched", () => {
    const r = applyRecipe(original, [
      { op: "trim", col: null },
      { op: "case", col: "Name", mode: "title" },
      { op: "case", col: "Email", mode: "lower" },
      { op: "date", col: "Joined", order: "dmy" },
      { op: "number", col: "Spend", decimal: "dot" },
      { op: "drop_empty_rows" },
      { op: "dedupe", cols: null },
      { op: "rule", col: "Email", rule: "email" },
    ]);
    expect(r.table.rows).toEqual([["Ana Lopez", "ana@x.com", "2025-04-03", "1200"], ["Bo", "not-an-email", "2025-04-03", "-45"]]);
    expect(r.invalid.get(1)?.get(1)).toBe("Not a valid email");
    expect(original.rows[0]![0]).toBe("  ana LOPEZ ");
  });

  it("removes rows that fail checks only when asked", () => {
    const r = applyRecipe(original, [{ op: "drop_empty_rows" }, { op: "rule", col: "Email", rule: "email" }, { op: "drop_invalid" }]);
    expect(r.table.rows.map((x) => x[0])).toEqual(["  ana LOPEZ ", "Ana Lopez"]);
  });

  it("reports a step that points at a removed column instead of crashing", () => {
    const r = applyRecipe(original, [{ op: "drop_col", col: "Spend" }, { op: "number", col: "Spend", decimal: "dot" }]);
    expect(r.log[1]!.error).toMatch(/no longer exists/);
  });

  it("suggests the obvious fixes", () => {
    const ids = suggest(original, []).map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(["trim", "empty", "num:Spend", "date:Joined", "lower:Email", "email:Email"]));
  });
});
