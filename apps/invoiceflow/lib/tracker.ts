/**
 * INVOICE-TO-PAYMENT TRACKER: timeline, reminder schedule, drafted reminders, payment risk and client history.
 * Pure functions, unit tested. Reminders are only ever DRAFTED here: a person reads, edits and sends them.
 */
import { addDays, money } from "./money.ts";

export type Step = { key: "before" | "due" | "late7" | "late14" | "late30"; offset: number; label: string };
export const SCHEDULE: Step[] = [
  { key: "before", offset: -3, label: "Friendly heads-up" },
  { key: "due", offset: 0, label: "Due today" },
  { key: "late7", offset: 7, label: "First reminder" },
  { key: "late14", offset: 14, label: "Second reminder" },
  { key: "late30", offset: 30, label: "Final notice" },
];
export const isStepKey = (k: unknown): k is Step["key"] => SCHEDULE.some((s) => s.key === k);

export type Done = { step: string; status: "sent" | "skipped"; at: string; by?: string };
export type PlanRow = Step & { date: string; state: "sent" | "skipped" | "ready" | "passed" | "upcoming" | "not-needed"; at?: string; by?: string };

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400_000);

/**
 * Where each reminder stands. The latest step whose date has come is "ready"; older unsent ones are "passed"
 * (they can still be sent, but the ready one is the useful one). Nothing is needed once the invoice is settled or void.
 */
export function reminderPlan(inv: { status: string; due_date: string; sent_on: string | null; balance: number }, done: Done[], today: string): PlanRow[] {
  const settled = inv.balance <= 0 || inv.status === "void" || inv.status === "draft";
  const rows: PlanRow[] = SCHEDULE.map((s) => {
    const date = addDays(inv.due_date, s.offset);
    const d = done.find((x) => x.step === s.key);
    if (d) return { ...s, date, state: d.status, at: d.at, by: d.by };
    if (settled) return { ...s, date, state: "not-needed" };
    if (inv.sent_on && date < inv.sent_on) return { ...s, date, state: "not-needed" }; // sent after this point
    return { ...s, date, state: date <= today ? "passed" : "upcoming" };
  });
  // Only a step after the last one a person handled can be "ready": an old heads-up never comes back after a later reminder.
  const lastDone = rows.findLastIndex((r) => r.state === "sent" || r.state === "skipped");
  const due = rows.filter((r, i) => r.state === "passed" && i > lastDone);
  if (due.length) due.at(-1)!.state = "ready";
  return rows;
}

/** The reminder a person should look at now, if any. */
export const readyStep = (plan: PlanRow[]) => plan.find((r) => r.state === "ready") ?? null;

// ---------- Drafted reminder (built-in; Claude may rewrite it on request) ----------

export function draftReminder(step: Step["key"], d: {
  label: string; client: string | null; business: string; balance: number; total: number; currency: string;
  due_date: string; today: string; link: string;
}) {
  const m = (c: number) => money(c, d.currency);
  const late = days(d.due_date, d.today);
  const hi = d.client ? `Hi ${d.client},` : "Hi,";
  const amount = d.balance < d.total ? `the remaining ${m(d.balance)} (of ${m(d.total)})` : m(d.balance);
  const due = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d.due_date}T00:00:00Z`));
  const sign = `Thank you,\n${d.business}`;
  const view = `You can view and download it here:\n${d.link}`;
  switch (step) {
    case "before":
      return { subject: `${d.label} is due on ${due}`, body: `${hi}\n\nA quick note that invoice ${d.label} for ${amount} is due on ${due}.\n\n${view}\n\n${sign}` };
    case "due":
      return { subject: `${d.label} is due today`, body: `${hi}\n\nInvoice ${d.label} for ${amount} is due today. If you have already paid, please ignore this message.\n\n${view}\n\n${sign}` };
    case "late7":
      return { subject: `Reminder: ${d.label} is ${late} days overdue`, body: `${hi}\n\nI hope all is well. Invoice ${d.label} for ${amount} was due on ${due} and is now ${late} days overdue. Could you let me know when payment is planned?\n\n${view}\n\n${sign}` };
    case "late14":
      return { subject: `Second reminder: ${d.label} (${late} days overdue)`, body: `${hi}\n\nI am following up on invoice ${d.label} for ${amount}, which was due on ${due}. It is now ${late} days overdue. If there is a problem with the invoice, please tell me and I will sort it out.\n\n${view}\n\n${sign}` };
    case "late30":
      return { subject: `Final notice: ${d.label} is ${late} days overdue`, body: `${hi}\n\nInvoice ${d.label} for ${amount} is now ${late} days overdue. Please arrange payment within 7 days, or reply to agree a payment plan.\n\n${view}\n\n${sign}` };
  }
}

// ---------- Timeline ----------

export type Event = { date: string; kind: "created" | "sent" | "viewed" | "due" | "reminder" | "payment" | "paid" | "next"; text: string; future?: boolean };

/** The date the invoice became fully paid, or null. */
export function fullyPaidOn(total: number, payments: { amount_cents: number; paid_on: string }[]) {
  let sum = 0;
  for (const p of [...payments].sort((a, b) => a.paid_on.localeCompare(b.paid_on))) {
    sum += p.amount_cents;
    if (total > 0 && sum >= total) return p.paid_on;
  }
  return null;
}

const ORDER: Event["kind"][] = ["created", "sent", "viewed", "reminder", "payment", "paid", "due", "next"];

export function timeline(inv: {
  created_on: string; sent_on: string | null; viewed_on: string | null; due_date: string; total: number; currency: string; status: string;
  payments: { amount_cents: number; paid_on: string; method: string }[];
}, plan: PlanRow[], today: string): Event[] {
  const m = (c: number) => money(c, inv.currency);
  const ev: Event[] = [{ date: inv.created_on, kind: "created", text: "Invoice created" }];
  if (inv.sent_on) ev.push({ date: inv.sent_on, kind: "sent", text: "Sent to the client" });
  if (inv.viewed_on) ev.push({ date: inv.viewed_on, kind: "viewed", text: "Client opened the invoice" });
  for (const r of plan) if (r.state === "sent" && r.at) ev.push({ date: r.at, kind: "reminder", text: `Reminder sent: ${r.label}${r.by ? ` (by ${r.by})` : ""}` });
  for (const p of inv.payments) ev.push({ date: p.paid_on, kind: "payment", text: `Payment received: ${m(p.amount_cents)} by ${p.method.toLowerCase()}` });
  const paidOn = fullyPaidOn(inv.total, inv.payments);
  if (paidOn) {
    const late = days(inv.due_date, paidOn);
    ev.push({ date: paidOn, kind: "paid", text: `Paid in full${late > 0 ? `, ${late} day${late === 1 ? "" : "s"} late` : late < 0 ? `, ${-late} day${late === -1 ? "" : "s"} early` : ", on the due date"}` });
  }
  if (inv.status !== "draft" && inv.status !== "void") {
    ev.push({ date: inv.due_date, kind: "due", text: paidOn || inv.due_date >= today ? "Due date" : `Due date: ${days(inv.due_date, today)} days ago`, future: inv.due_date > today });
    const next = plan.find((r) => r.state === "ready") ?? plan.find((r) => r.state === "upcoming");
    if (next) ev.push({ date: next.state === "ready" ? today : next.date, kind: "next", text: next.state === "ready" ? `Next: send the “${next.label}” reminder` : `Next: “${next.label}” reminder`, future: true });
  }
  return ev.sort((a, b) => a.date.localeCompare(b.date) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

// ---------- Client history and payment risk ----------

export type HistoryInvoice = { status: string; issue_date: string; due_date: string; total: number; balance: number; paid_on: string | null };

/** How a client has paid before: only invoices that were paid in full count for timing. */
export function clientStats(invs: HistoryInvoice[]) {
  const billed = invs.filter((i) => i.status !== "draft" && i.status !== "void");
  const closed = billed.filter((i) => i.paid_on);
  const late = closed.map((i) => days(i.due_date, i.paid_on!));
  const toPay = closed.map((i) => days(i.issue_date, i.paid_on!));
  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  return {
    invoiced: billed.reduce((a, i) => a + i.total, 0),
    paid: billed.reduce((a, i) => a + i.total - i.balance, 0),
    owed: billed.reduce((a, i) => a + i.balance, 0),
    closed: closed.length,
    avgDaysToPay: avg(toPay),
    avgDaysLate: avg(late),
    onTimePct: closed.length ? Math.round((late.filter((d) => d <= 0).length / closed.length) * 100) : null,
    lateCount: late.filter((d) => d > 0).length,
  };
}

export type Risk = { level: "low" | "medium" | "high"; score: number; reasons: string[] };

/** A simple, explainable payment-risk score for one open invoice, from this client's own history. */
export function paymentRisk(inv: { status: string; due_date: string; sent_on: string | null; viewed: boolean; paid: number; balance: number }, history: ReturnType<typeof clientStats>, today: string): Risk | null {
  if (!["sent", "partial", "overdue"].includes(inv.status) || inv.balance <= 0) return null;
  let score = 0;
  const why: [number, string][] = []; // [how much it adds, reason]
  if (history.closed === 0) { score += 1; why.push([1, "No payment history with this client yet"]); }
  else if (history.avgDaysLate! > 7) { score += 2; why.push([2, `Usually pays ${history.avgDaysLate} days late`]); }
  else if (history.avgDaysLate! > 0) { score += 1; why.push([1, `Usually pays ${history.avgDaysLate} day${history.avgDaysLate === 1 ? "" : "s"} late`]); }
  else why.push([0, history.avgDaysLate! < 0 ? `Usually pays ${-history.avgDaysLate!} day${history.avgDaysLate === -1 ? "" : "s"} early` : "Usually pays on the due date"]);
  if (history.closed >= 2 && history.lateCount / history.closed >= 0.5) { score += 1; why.push([1, `Paid ${history.lateCount} of ${history.closed} invoices late`]); }
  const over = days(inv.due_date, today);
  if (over > 30) { score += 3; why.push([3, `${over} days overdue`]); }
  else if (over > 7) { score += 2; why.push([2, `${over} days overdue`]); }
  else if (over > 0) { score += 1; why.push([1, `${over} day${over === 1 ? "" : "s"} overdue`]); }
  if (!inv.viewed && inv.sent_on && days(inv.sent_on, today) >= 3) { score += 1; why.push([1, "Has not opened the invoice"]); }
  if (inv.paid > 0) { score -= 1; why.push([-1, "Has already paid part of it"]); }
  // What raises the risk comes first; reassuring facts last.
  const reasons = [...why].sort((x, y) => y[0] - x[0]).map((w) => w[1]); // sort is stable: ties keep their order
  return { level: score >= 4 ? "high" : score >= 2 ? "medium" : "low", score, reasons };
}

export const RISK_LABEL = { low: "Low risk", medium: "Watch", high: "High risk" } as const;
