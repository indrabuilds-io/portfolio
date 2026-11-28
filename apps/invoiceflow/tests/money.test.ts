import { describe, expect, it } from "vitest";
import { addDays, lineAmount, money, parseMoney, statusOf, totals } from "../lib/money.ts";
import { PdfPage, buildPdf, textWidth } from "../lib/pdf.ts";

describe("invoice maths", () => {
  it("rounds line amounts to the cent", () => {
    expect(lineAmount({ qty: 1.5, unit_cents: 3333 })).toBe(5000); // 49.995 → 50.00
    expect(lineAmount({ qty: 3, unit_cents: 1999 })).toBe(5997);
  });

  it("groups tax by rate and adds it up", () => {
    const t = totals([
      { description: "Design", qty: 10, unit_cents: 9500, tax_rate: 20 },
      { description: "Hosting", qty: 1, unit_cents: 2500, tax_rate: 20 },
      { description: "Book", qty: 2, unit_cents: 1250, tax_rate: 0 },
      { description: "Food", qty: 1, unit_cents: 999, tax_rate: 5.5 },
    ]);
    expect(t.subtotal).toBe(95000 + 2500 + 2500 + 999);
    expect(t.byRate).toEqual([{ rate: 5.5, base: 999, tax: 55 }, { rate: 20, base: 97500, tax: 19500 }]);
    expect(t.total).toBe(t.subtotal + 19555);
  });

  it("works out the status", () => {
    const base = { base: "sent" as const, total: 10000, due_date: "2026-01-10" };
    expect(statusOf({ ...base, paid: 0 }, "2026-01-05")).toBe("sent");
    expect(statusOf({ ...base, paid: 4000 }, "2026-01-05")).toBe("partial");
    expect(statusOf({ ...base, paid: 4000 }, "2026-01-11")).toBe("overdue");
    expect(statusOf({ ...base, paid: 10000 }, "2026-02-01")).toBe("paid");
    expect(statusOf({ ...base, base: "draft", paid: 0 }, "2030-01-01")).toBe("draft");
    expect(statusOf({ ...base, base: "void", paid: 0 }, "2030-01-01")).toBe("void");
  });

  it("parses and formats money", () => {
    expect(parseMoney("$1,234.5")).toBe(123450);
    expect(parseMoney("12.345")).toBeNull();
    expect(parseMoney("-5")).toBeNull();
    expect(money(123450)).toBe("$1,234.50");
    expect(addDays("2026-01-30", 30)).toBe("2026-03-01");
  });
});

describe("pdf", () => {
  it("measures text and writes a valid PDF", () => {
    expect(textWidth("Total", 10)).toBeCloseTo(22.23, 2); // T611 + o556 + t278 + a556 + l222
    const p = new PdfPage();
    p.text("Invoice (draft) \\ test", 50, 60, { size: 20, bold: true });
    p.text("$1,234.50", 545, 100, { align: "right" });
    const s = Buffer.from(buildPdf([p], "Invoice")).toString("latin1");
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s).toContain("(Invoice \\(draft\\) \\\\ test) Tj");
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
  });
});
