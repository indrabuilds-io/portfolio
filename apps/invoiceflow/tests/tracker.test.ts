import { describe, expect, it } from "vitest";
import { clientStats, draftReminder, fullyPaidOn, paymentRisk, readyStep, reminderPlan, timeline } from "../lib/tracker.ts";

const today = "2026-11-24";

describe("reminder schedule", () => {
  it("marks the latest due step ready and older unsent ones passed", () => {
    const plan = reminderPlan({ status: "overdue", due_date: "2026-11-03", sent_on: "2026-10-20", balance: 5000 }, [{ step: "due", status: "sent", at: "2026-11-03" }], today);
    expect(plan.map((r) => [r.key, r.date, r.state])).toEqual([
      ["before", "2026-10-31", "passed"], ["due", "2026-11-03", "sent"], ["late7", "2026-11-10", "passed"],
      ["late14", "2026-11-17", "ready"], ["late30", "2026-12-03", "upcoming"],
    ]);
    expect(readyStep(plan)?.key).toBe("late14");
  });
  it("never brings back an older missed step once a later one was handled", () => {
    const plan = reminderPlan({ status: "overdue", due_date: "2026-11-03", sent_on: "2026-10-20", balance: 5000 },
      [{ step: "due", status: "sent", at: "2026-11-03" }, { step: "late14", status: "sent", at: "2026-11-24" }], today);
    expect(readyStep(plan)).toBeNull();
    expect(plan.find((r) => r.key === "before")!.state).toBe("passed");
  });
  it("needs nothing once paid, and skips steps before the invoice was sent", () => {
    expect(reminderPlan({ status: "paid", due_date: "2026-11-03", sent_on: "2026-10-20", balance: 0 }, [], today).every((r) => r.state === "not-needed")).toBe(true);
    const late = reminderPlan({ status: "sent", due_date: "2026-11-26", sent_on: "2026-11-24", balance: 100 }, [], today);
    expect(late[0]).toMatchObject({ key: "before", state: "not-needed" }); // heads-up date (23rd) is before it was sent
    expect(late[1]).toMatchObject({ key: "due", state: "upcoming" });
  });
});

describe("drafted reminders", () => {
  const base = { label: "INV-0009", client: "Peak Fitness", business: "Northwind Studio", total: 240000, currency: "USD", due_date: "2026-11-03", today, link: "https://x/i/abc" };
  it("says how late, how much, and links to the invoice", () => {
    const r = draftReminder("late14", { ...base, balance: 240000 });
    expect(r.subject).toBe("Second reminder: INV-0009 (21 days overdue)");
    expect(r.body).toContain("Hi Peak Fitness,");
    expect(r.body).toContain("$2,400.00");
    expect(r.body).toContain("https://x/i/abc");
  });
  it("mentions what is left when part is paid", () => {
    expect(draftReminder("due", { ...base, balance: 40000 }).body).toContain("the remaining $400.00 (of $2,400.00)");
  });
});

describe("timeline", () => {
  it("orders what happened, with the next step at the end", () => {
    const plan = reminderPlan({ status: "partial", due_date: "2026-12-01", sent_on: "2026-11-01", balance: 500 }, [], today);
    const ev = timeline({ created_on: "2026-11-01", sent_on: "2026-11-01", viewed_on: "2026-11-02", due_date: "2026-12-01", total: 1000, currency: "USD", status: "partial",
      payments: [{ amount_cents: 500, paid_on: "2026-11-10", method: "Card" }] }, plan, today);
    expect(ev.map((e) => e.kind)).toEqual(["created", "sent", "viewed", "payment", "next", "due"]);
    expect(ev.find((e) => e.kind === "payment")!.text).toBe("Payment received: $5.00 by card");
    expect(ev.find((e) => e.kind === "next")!.text).toBe("Next: “Friendly heads-up” reminder");
  });
  it("knows when an invoice was paid in full, and how late", () => {
    expect(fullyPaidOn(1000, [{ amount_cents: 600, paid_on: "2026-11-05" }, { amount_cents: 400, paid_on: "2026-11-09" }])).toBe("2026-11-09");
    const ev = timeline({ created_on: "2026-10-01", sent_on: "2026-10-01", viewed_on: null, due_date: "2026-10-15", total: 1000, currency: "USD", status: "paid",
      payments: [{ amount_cents: 1000, paid_on: "2026-10-18", method: "Bank transfer" }] }, [], today);
    expect(ev.find((e) => e.kind === "paid")!.text).toBe("Paid in full, 3 days late");
  });
});

describe("client history and payment risk", () => {
  const late = clientStats([
    { status: "paid", issue_date: "2026-06-01", due_date: "2026-06-15", total: 1000, balance: 0, paid_on: "2026-07-01" },
    { status: "paid", issue_date: "2026-08-01", due_date: "2026-08-15", total: 2000, balance: 0, paid_on: "2026-08-30" },
    { status: "overdue", issue_date: "2026-10-20", due_date: "2026-11-03", total: 3000, balance: 3000, paid_on: null },
  ]);
  it("works out averages from paid invoices only", () => {
    expect(late).toMatchObject({ invoiced: 6000, paid: 3000, owed: 3000, closed: 2, avgDaysToPay: 30, avgDaysLate: 16, onTimePct: 0, lateCount: 2 });
  });
  it("explains a high risk", () => {
    const r = paymentRisk({ status: "overdue", due_date: "2026-11-03", sent_on: "2026-10-20", viewed: true, paid: 0, balance: 3000 }, late, today)!;
    expect(r.level).toBe("high");
    expect(r.reasons).toEqual(["Usually pays 16 days late", "21 days overdue", "Paid 2 of 2 invoices late"]);
  });
  it("is low for a good payer not yet due, and absent when settled", () => {
    const good = clientStats([{ status: "paid", issue_date: "2026-06-01", due_date: "2026-06-30", total: 1000, balance: 0, paid_on: "2026-06-20" }]);
    expect(paymentRisk({ status: "sent", due_date: "2026-12-10", sent_on: "2026-11-20", viewed: true, paid: 0, balance: 10 }, good, today)).toMatchObject({ level: "low", reasons: ["Usually pays 10 days early"] });
    expect(paymentRisk({ status: "paid", due_date: "2026-12-10", sent_on: "2026-11-20", viewed: true, paid: 10, balance: 0 }, good, today)).toBeNull();
  });
});
