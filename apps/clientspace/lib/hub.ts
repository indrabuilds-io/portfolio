/**
 * Client Progress Hub rules: milestone progress, file-request templates, link expiry, reminder text and the
 * activity summary. Free, built-in, pure, unit tested.
 */

export type Milestone = { id: string; title: string; due_date: string | null; done_at: Date | string | null };

/** Share of milestones done, the next open one, and whether anything open is past its date. */
export function progress(ms: Milestone[], today: string) {
  const done = ms.filter((m) => m.done_at).length;
  const open = ms.filter((m) => !m.done_at).sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  return {
    done, total: ms.length, pct: ms.length ? Math.round((done / ms.length) * 100) : 0,
    next: open[0] ?? null, late: open.filter((m) => m.due_date && m.due_date < today).length,
  };
}

/** Ready-made sets of things to ask a client for. */
export const REQUEST_TEMPLATES: Record<string, { name: string; items: [title: string, note: string][] }> = {
  brand: { name: "Brand assets", items: [
    ["Logo files", "SVG or PNG, the full-colour and white versions if you have them."],
    ["Brand colours", "A PDF or screenshot of your brand guide, or the colour codes."],
    ["Fonts", "Font names or files you have a licence for."],
  ] },
  website: { name: "Website content", items: [
    ["Page copy", "One document per page is easiest. Rough drafts are fine."],
    ["Photos", "Team, office or product photos you own the rights to."],
    ["Team bios", "Name, role and two sentences per person."],
  ] },
  onboarding: { name: "Project start", items: [
    ["Signed agreement", "The signed scope of work as a PDF."],
    ["Billing details", "Company name, address and tax number for invoices."],
  ] },
};

export const EXPIRY = { never: "Never", "7": "7 days", "30": "30 days", "90": "90 days" } as const;

export function expiryDate(choice: string, now = Date.now()): Date | null {
  return choice in EXPIRY && choice !== "never" ? new Date(now + Number(choice) * 86400_000) : null;
}

export function expiryState(expiresAt: Date | string | null, now = Date.now()) {
  if (!expiresAt) return { expired: false, daysLeft: null as number | null };
  const left = (new Date(expiresAt).getTime() - now) / 86400_000;
  return { expired: left <= 0, daysLeft: Math.max(0, Math.ceil(left)) };
}

/** Approvals worth a nudge: pending for 3+ days, or due within 1 day, and not reminded in the last 2 days. */
export function needsReminder(a: { status: string; created_at: Date | string; due_date: string | null; reminded_at: Date | string | null }, now = Date.now()) {
  if (a.status !== "pending") return false;
  if (a.reminded_at && now - new Date(a.reminded_at).getTime() < 2 * 86400_000) return false;
  const waited = (now - new Date(a.created_at).getTime()) / 86400_000;
  const dueSoon = a.due_date ? (Date.parse(a.due_date) - now) / 86400_000 <= 1 : false;
  return waited >= 3 || dueSoon;
}

/** A short, friendly reminder the agency sends from their own email. */
export function reminderMessage(contact: string, agency: string, items: { title: string; due_date: string | null }[], link: string) {
  const first = contact.split(" ")[0] || contact;
  const fmt = (d: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(d));
  const list = items.map((i) => `- ${i.title}${i.due_date ? ` (needed by ${fmt(i.due_date)})` : ""}`).join("\n");
  return `Hi ${first},\n\nA quick reminder: ${items.length === 1 ? "this item is" : "these items are"} waiting for your approval:\n${list}\n\nYou can approve or ask for changes here: ${link}\n\nThanks!\n${agency}`;
}

export type Act = { actor: string; from_client: boolean; text: string; created_at: Date | string };

/**
 * Plain summary of the last `days` days, built only from the activity log and open items.
 * e.g. "Last 14 days: Hannah approved 1 item and uploaded 2 files. 2 approvals are waiting (1 past its date). 1 file request is open."
 */
export function activitySummary(
  acts: Act[], open: { approvalsWaiting: number; approvalsLate: number; requestsOpen: number; tasksOpen: number }, now = Date.now(), days = 14,
) {
  const recent = acts.filter((a) => now - new Date(a.created_at).getTime() <= days * 86400_000);
  const count = (fromClient: boolean, re: RegExp) => recent.filter((a) => a.from_client === fromClient && re.test(a.text)).length;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const client = {
    approved: count(true, /^approved\b/), changes: count(true, /^requested changes/), uploads: count(true, /^uploaded\b/),
    tasks: count(true, /^completed\b/), requests: count(true, /^sent the requested\b/),
  };
  const team = { sent: count(false, /^(asked for approval|sent version)\b/), uploads: count(false, /^uploaded\b/) };
  const lines: string[] = [];
  const did: string[] = [];
  if (client.approved) did.push(`approved ${plural(client.approved, "item")}`);
  if (client.changes) did.push(`asked for changes on ${plural(client.changes, "item")}`);
  if (client.uploads) did.push(`uploaded ${plural(client.uploads, "file")}`);
  if (client.tasks) did.push(`completed ${plural(client.tasks, "task")}`);
  lines.push(did.length ? `Last ${days} days: the client ${did.join(", ")}.` : `Last ${days} days: no activity from the client.`);
  if (team.sent || team.uploads) lines.push(`Your team sent ${plural(team.sent, "item")} for approval and shared ${plural(team.uploads, "file")}.`);
  const waiting: string[] = [];
  if (open.approvalsWaiting) waiting.push(`${plural(open.approvalsWaiting, "approval")} waiting${open.approvalsLate ? ` (${open.approvalsLate} past its date)` : ""}`);
  if (open.requestsOpen) waiting.push(`${plural(open.requestsOpen, "file request")} open`);
  if (open.tasksOpen) waiting.push(`${plural(open.tasksOpen, "client task")} to do`);
  lines.push(waiting.length ? `Open now: ${waiting.join(", ")}.` : "Nothing is waiting on the client.");
  return lines.join(" ");
}
