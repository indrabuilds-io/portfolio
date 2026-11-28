/**
 * Messages for the outbox, the day summary and availability suggestions. Free, built-in, pure, unit tested.
 * Nothing here sends email: messages wait in the outbox until email is set up.
 */

export type MsgKind = "confirmation" | "reminder" | "moved" | "cancelled" | "waitlist";
type B = { customer_name: string; service_name: string; staff_name?: string | null; starts_at: Date; link: string; business: string; tz: string };

const when = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("en", { timeZone: tz, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(d);

export function message(kind: MsgKind, b: B): { subject: string; body: string } {
  const first = b.customer_name.split(" ")[0] || b.customer_name;
  const what = `${b.service_name}${b.staff_name ? ` with ${b.staff_name}` : ""}`;
  const at = when(b.starts_at, b.tz);
  switch (kind) {
    case "confirmation": return { subject: `Booked: ${b.service_name}, ${at}`, body: `Hi ${first},\n\nYou're booked for ${what} on ${at}.\n\nChange or cancel: ${b.link}\n\n${b.business}` };
    case "reminder": return { subject: `Reminder: ${b.service_name}, ${at}`, body: `Hi ${first},\n\nA reminder: ${what} on ${at}.\n\nNeed to change it? ${b.link}\n\n${b.business}` };
    case "moved": return { subject: `New time: ${b.service_name}, ${at}`, body: `Hi ${first},\n\nYour ${what} is now on ${at}.\n\nDetails: ${b.link}\n\n${b.business}` };
    case "cancelled": return { subject: `Cancelled: ${b.service_name}`, body: `Hi ${first},\n\nYour ${what} on ${at} is cancelled.\n\nBook again any time: ${b.link}\n\n${b.business}` };
    case "waitlist": return { subject: `A time opened: ${b.service_name}`, body: `Hi ${first},\n\nA time opened on the day you were waiting for: ${at}.\nIt goes to whoever books first: ${b.link}\n\n${b.business}` };
  }
}

/** Reminders go out 24 hours before; none for bookings that start in less than 2 hours. */
export function reminderAt(startsAt: Date, now = new Date()): Date | null {
  const at = new Date(startsAt.getTime() - 24 * 3600_000);
  if (startsAt.getTime() - now.getTime() < 2 * 3600_000) return null;
  return at.getTime() < now.getTime() ? now : at;
}

// ---------- Day summary ----------

type DayB = { starts_at: Date; ends_at: Date; customer_name: string; customer_email: string; staff_name: string | null; status: string };

export function daySummary(
  bookings: DayB[], ctx: { tz: string; noShowEmails: Set<string>; waitlist: number; open: { start: Date; end: Date }[] },
) {
  const t = (d: Date) => new Intl.DateTimeFormat("en", { timeZone: ctx.tz, hour: "numeric", minute: "2-digit" }).format(d);
  const list = bookings.filter((b) => b.status === "confirmed").sort((a, b) => +a.starts_at - +b.starts_at);
  const lines: string[] = [];
  if (!list.length) lines.push("No bookings today.");
  else {
    lines.push(`${list.length} booking${list.length === 1 ? "" : "s"} today, from ${t(list[0]!.starts_at)} (${list[0]!.customer_name}) to ${t(list.at(-1)!.starts_at)}.`);
    const per = new Map<string, number>();
    for (const b of list) if (b.staff_name) per.set(b.staff_name, (per.get(b.staff_name) ?? 0) + 1);
    if (per.size > 1) lines.push([...per].map(([n, c]) => `${n.split(" ")[0]} ${c}`).join(", ") + ".");
    const risky = [...new Set(list.filter((b) => ctx.noShowEmails.has(b.customer_email.toLowerCase())).map((b) => b.customer_name))];
    if (risky.length) lines.push(`Missed a booking before: ${risky.join(", ")}. A quick reminder call may help.`);
  }
  // Longest free stretch inside opening hours (only gaps of 60 minutes or more are worth a mention).
  let best: { start: Date; end: Date } | null = null;
  for (const o of ctx.open) {
    let cursor = o.start;
    for (const b of [...list.filter((x) => x.ends_at > o.start && x.starts_at < o.end)].sort((a, c) => +a.starts_at - +c.starts_at)) {
      if (+b.starts_at - +cursor > +(best ? best.end : 0) - +(best ? best.start : 0)) best = { start: cursor, end: b.starts_at };
      if (b.ends_at > cursor) cursor = b.ends_at;
    }
    if (+o.end - +cursor > +(best ? best.end : 0) - +(best ? best.start : 0)) best = { start: cursor, end: o.end };
  }
  if (best && +best.end - +best.start >= 60 * 60_000) lines.push(`Longest free time: ${t(best.start)}–${t(best.end)}.`);
  if (ctx.waitlist) lines.push(`${ctx.waitlist} ${ctx.waitlist === 1 ? "person is" : "people are"} on the waitlist.`);
  return lines.join(" ");
}

// ---------- Availability suggestions ----------

const WD = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

/**
 * From booked minutes vs open minutes per person and weekday (over a few weeks): 80%+ busy → suggest more hours,
 * 15% or less with at least 4 open hours a week → suggest fewer hours or a promotion. Waitlist demand is added.
 */
export function suggestions(
  usage: { staff: string; weekday: number; openMin: number; bookedMin: number }[],
  waitlistByWeekday: Map<number, number>,
) {
  const out: { kind: "busy" | "quiet" | "waitlist"; text: string; pct?: number }[] = [];
  for (const u of usage) {
    if (u.openMin <= 0) continue;
    const pct = Math.round((u.bookedMin / u.openMin) * 100);
    const name = u.staff.split(" ")[0];
    if (pct >= 80) out.push({ kind: "busy", pct, text: `${name} is ${pct}% booked on ${WD[u.weekday]}. Consider adding hours that day.` });
    else if (pct <= 15 && u.openMin >= 4 * 60) out.push({ kind: "quiet", pct, text: `${name} is only ${pct}% booked on ${WD[u.weekday]}. Fewer hours, or a special offer, could help.` });
  }
  for (const [wd, n] of waitlistByWeekday) if (n > 0) out.push({ kind: "waitlist", text: `${n} ${n === 1 ? "person is" : "people are"} waiting for a time on ${WD[wd]}.` });
  return out.sort((a, b) => (a.kind === b.kind ? (b.pct ?? 0) - (a.pct ?? 0) : a.kind === "busy" ? -1 : b.kind === "busy" ? 1 : a.kind === "waitlist" ? -1 : 1));
}
