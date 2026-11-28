import { describe, expect, it } from "vitest";
import { bankAmount, bankDate, csvRows, invoiceSummary, outstandingSummary, parseBankCsv, suggestMatches, validRange } from "../lib/g12b-rules.ts";

describe("bank statement CSV", () => {
  it("reads amounts and dates in common formats", () => {
    expect(bankAmount("1,234.50")).toBe(123450);
    expect(bankAmount("1.234,50")).toBe(123450);
    expect(bankAmount("(45.00)")).toBe(-4500);
    expect(bankAmount("-45")).toBe(-4500);
    expect(bankAmount("€ 99,9")).toBe(9990);
    expect(bankAmount("abc")).toBeNull();
    expect(bankDate("2026-11-03")).toBe("2026-11-03");
    expect(bankDate("03/11/2026")).toBe("2026-11-03");
    expect(bankDate("11/03/2026", "mdy")).toBe("2026-11-03");
    expect(bankDate("3 Nov 2026")).toBe("2026-11-03");
    expect(bankDate("31/02/2026")).toBeNull();
  });
  it("finds columns by name, keeps only money coming in, counts unreadable lines", () => {
    const r = parseBankCsv('Date,Description,Amount\n2026-11-03,"ACME LTD, INV-0012",1200.00\n2026-11-04,Office rent,-900.00\nbad,x,1\n');
    expect(r).toEqual({ lines: [{ row: 2, date: "2026-11-03", description: "ACME LTD, INV-0012", amount: 120000 }], skipped: 1 });
    const split = parseBankCsv("Booking date;Details;Paid out;Paid in\n03.11.2026;Transfer Peak;;450,00\n");
    expect("lines" in split && split.lines[0]!.amount).toBe(45000);
    expect(parseBankCsv("When,What\n1,2")).toMatchObject({ error: expect.stringContaining("date column") });
  });
});

describe("match suggestions", () => {
  const line = { date: "2026-11-05", description: "PEAK FITNESS INV-0010 THANKS", amount: 50000 };
  it("prefers an already-recorded payment with the same amount nearby", () => {
    const s = suggestMatches(line, [{ id: "p1", invoice_id: "i1", label: "INV-0010", client: "Peak Fitness", amount: 50000, paid_on: "2026-11-04", matched: false }],
      [{ id: "i9", label: "INV-0009", number: 9, client: "Other", balance: 50000 }]);
    expect(s[0]).toMatchObject({ kind: "payment", paymentId: "p1" });
    expect(s[0]!.why).toContain("INV-0010 in the text");
  });
  it("ignores matched or far-away payments; suggests the invoice named in the text, even as a part payment", () => {
    const s = suggestMatches(line, [
      { id: "p1", invoice_id: "i1", label: "INV-0010", client: null, amount: 50000, paid_on: "2026-11-04", matched: true },
      { id: "p2", invoice_id: "i2", label: "INV-0002", client: null, amount: 50000, paid_on: "2026-10-01", matched: false },
    ], [{ id: "i10", label: "INV-0010", number: 10, client: "Peak Fitness", balance: 80000 }, { id: "i3", label: "INV-0003", number: 3, client: "X", balance: 20000 }]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ kind: "invoice", invoiceId: "i10", amount: 50000 });
    expect(s[0]!.why).toContain("part payment");
  });
  it("does not suggest overpaying an invoice it only guesses by amount", () => {
    expect(suggestMatches({ date: "2026-11-05", description: "transfer", amount: 30000 }, [], [{ id: "a", label: "INV-0001", number: 1, client: null, balance: 20000 }])).toEqual([]);
    expect(suggestMatches({ date: "2026-11-05", description: "inv 1", amount: 30000 }, [], [{ id: "a", label: "INV-0001", number: 1, client: null, balance: 20000 }])).toEqual([]);
  });
});

describe("reports", () => {
  const invs = [
    { kind: "invoice", status: "paid", issue_date: "2026-11-02", due_date: "2026-11-16", currency: "USD", total: 1000, balance: 0, client: "A" },
    { kind: "invoice", status: "overdue", issue_date: "2026-09-01", due_date: "2026-09-15", currency: "USD", total: 500, balance: 500, client: "B" },
    { kind: "invoice", status: "sent", issue_date: "2026-11-10", due_date: "2026-12-10", currency: "EUR", total: 700, balance: 700, client: "C" },
    { kind: "invoice", status: "draft", issue_date: "2026-11-11", due_date: "2026-12-11", currency: "USD", total: 900, balance: 900, client: "A" },
    { kind: "estimate", status: "sent", issue_date: "2026-11-11", due_date: "2026-12-11", currency: "USD", total: 900, balance: 0, client: "A" },
  ];
  it("summarises invoices issued in the range per currency (no drafts, no estimates)", () => {
    const s = invoiceSummary(invs, "2026-11-01", "2026-11-30");
    expect(s.count).toBe(2);
    expect(s.byCurrency).toEqual([{ currency: "USD", total: 1000, open: 0, count: 1 }, { currency: "EUR", total: 700, open: 700, count: 1 }]);
  });
  it("ages what is owed on a day, per currency and client", () => {
    const o = outstandingSummary(invs, "2026-11-20");
    expect(o.count).toBe(2);
    expect(o.byCurrency[1]).toMatchObject({ currency: "USD", total: 500, clients: [["B", 500]] });
    expect(o.byCurrency[1]!.aging[3]).toEqual({ label: "60+ days late", amount: 500 });
    expect(o.byCurrency[0]!.aging[0]!.amount).toBe(700);
  });
  it("checks ranges and makes spreadsheet-safe CSV", () => {
    expect(validRange("2026-11-30", "2026-11-01", "2026-12-01")).toMatchObject({ from: "2026-11-01", to: "2026-11-30", note: expect.any(String) });
    expect(validRange("x", undefined, "2026-12-05")).toMatchObject({ from: "2026-12-01", to: "2026-12-05" });
    expect(csvRows([["=SUM(A1)", -12.5, 'a "b"']])).toBe(`"'=SUM(A1)","-12.5","a ""b"""\r\n`);
  });
});
