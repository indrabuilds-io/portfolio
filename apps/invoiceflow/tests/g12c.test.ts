import { describe, expect, it } from "vitest";
import { readBill, tidyBill } from "../lib/g12c-rules.ts";

const BILL = `Northwind Hosting Ltd
12 Harbour Road, Leeds LS1 4AB
billing@northwind.example

INVOICE
Invoice No: NW-2026-0417
Invoice date: 04/11/2026
Due date: 18/11/2026

Bill to: Studio Example
Cloud server (November)      1 x 80.00      80.00
Backups                      1 x 20.00      20.00
Subtotal                                    100.00
VAT 20%                                      20.00
Total due                               £120.00
`;

describe("built-in bill reader", () => {
  it("finds vendor, number, date, total, tax and currency", () => {
    const r = readBill(BILL);
    expect(r).toMatchObject({ vendor: "Northwind Hosting Ltd", number: "NW-2026-0417", date: "2026-11-04", total: 12000, tax: 2000, currency: "GBP" });
    expect(r.missing).toEqual([]);
  });
  it("takes what the bill costs: the total, not what is still due, never the subtotal", () => {
    const r = readBill("Acme USD\nSubtotal 90.00\nTotal 100.00\nPaid 40.00\nAmount due 60.00\n");
    expect(r.total).toBe(10000);
    expect(r.currency).toBe("USD");
    // An already-paid bill: "Amount due 0.00" is skipped.
    expect(readBill("Acme\nTotal $4,668.00\nPaid -$4,668.00\nBalance due $0.00\n").total).toBe(466800);
    // No total line at all: the amount due is used.
    expect(readBill("Acme\nAmount due 60.00\n").total).toBe(6000);
  });
  it("reads month-first dates when told, and comma decimals", () => {
    const r = readBill("Café Lumen\nDate: 11/04/2026\nGrand total € 1.234,50\n", "mdy");
    expect(r).toMatchObject({ date: "2026-11-04", total: 123450, currency: "EUR" });
  });
  it("says what it could not find", () => {
    const r = readBill("INVOICE\nthank you\n");
    expect(r.missing).toEqual(["vendor", "date", "total"]);
  });
  it("does not mistake a VAT number for the tax amount", () => {
    expect(readBill("Shop\nVAT No: GB123456789\nTotal 50.00\n").tax).toBeNull();
  });
});

describe("tidy values from any reader", () => {
  it("drops impossible values and warns about a future date", () => {
    const t = tidyBill({ vendor: "  A   B ", number: "X-1<script>", date: "2099-01-01", total: 500, tax: 900, currency: "usd" }, "2026-11-27");
    expect(t).toMatchObject({ vendor: "A B", number: "X-1script", date: "2026-11-27", total: 500, tax: null, currency: null });
    expect(t.warnings[0]).toContain("future");
    expect(tidyBill({ total: 1.5 as unknown as number, date: "2026-02-30" }, "2026-11-27")).toMatchObject({ total: null, date: null });
  });
});
