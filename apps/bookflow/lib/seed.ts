import "server-only";
import { randomBytes } from "node:crypto";
import type { Sql } from "@p10/core/db.ts";
import { addDays, wallDate, weekday, zonedToUtc } from "./tz.ts";

export const newToken = () => randomBytes(18).toString("base64url");

const TZ = "America/New_York";
const SERVICES: [string, string, number, number, string][] = [
  ["Intro call", "A free 15-minute call to see if we are a good fit.", 15, 0, "#0ea5e9"],
  ["Strategy session", "One hour to plan your next quarter, with written notes after.", 60, 12000, "#f97316"],
  ["Design review", "We review your site or app and send a list of quick wins.", 30, 6000, "#8b5cf6"],
  ["Workshop", "A hands-on 90-minute session for your whole team.", 90, 24000, "#ef4444"],
  ["Founders circle", "A small-group coaching hour for up to 6 founders.", 60, 4000, "#22c55e"],
];
const PEOPLE = [
  ["Hannah Lee", "hannah@brightlabs.io"], ["Marco Bianchi", "marco@verdecafe.it"], ["Aisha Khan", "aisha@northpeak.co"],
  ["Tom Becker", "tom@beckerbau.de"], ["Lucía Fernández", "lucia@solmedia.es"], ["Kenji Sato", "kenji@tsukidev.jp"],
  ["Emma Johansson", "emma@nordicmed.se"], ["Ravi Patel", "ravi@greenleaf.in"], ["Olivia Brown", "olivia@harbourcafe.au"],
  ["Noah Williams", "noah@peakfit.com"], ["Chloé Martin", "chloe@atelier-m.fr"], ["Ben Carter", "ben@cartergroup.co.uk"],
];

// [day offset from today (business time), start "HH:MM", service index, person index, cancelled?]
const BOOKINGS: [number, string, number, number, boolean?][] = [
  [-6, "10:00", 1, 0], [-5, "14:00", 2, 1], [-3, "09:30", 0, 2], [-2, "11:00", 3, 3], [-1, "15:00", 1, 4],
  [0, "09:00", 0, 5], [0, "13:30", 2, 6], [0, "15:00", 1, 7],
  [1, "10:00", 3, 8], [1, "14:00", 0, 9], [2, "09:30", 1, 10], [2, "11:00", 2, 11, true],
  [3, "13:00", 1, 0], [4, "10:30", 2, 2], [6, "09:00", 3, 4], [7, "14:30", 1, 6], [8, "11:00", 0, 8], [10, "10:00", 2, 10],
];

export async function seedDemo(tx: Sql, ws: { workspaceId: string; userId: string }) {
  await tx`insert into bf_settings (workspace_id, business_name, timezone, buffer_min, notice_hours, horizon_days, step_min)
    values (${ws.workspaceId}, 'Northwind Studio', ${TZ}, 10, 2, 30, 30)`;
  const ids: string[] = [];
  for (const [name, description, duration, price, color] of SERVICES) {
    const [s] = await tx`insert into bf_services (workspace_id, name, description, duration_min, price_cents, color, capacity)
      values (${ws.workspaceId}, ${name}, ${description}, ${duration}, ${price}, ${color}, ${name === "Founders circle" ? 6 : 1}) returning id`;
    ids.push(s.id as string);
  }
  // Two people with their own calendars. Alex: Mon–Fri 9–12 and 13–17 (lunch break), Saturday morning.
  // Priya: Tue–Thu 10–16.
  const [alex] = await tx`insert into bf_staff (workspace_id, name, color, position) values (${ws.workspaceId}, 'Alex Morgan', '#ea580c', 0) returning id`;
  const [priya] = await tx`insert into bf_staff (workspace_id, name, color, position) values (${ws.workspaceId}, 'Priya Shah', '#0ea5e9', 1) returning id`;
  for (const wd of [1, 2, 3, 4, 5]) {
    await tx`insert into bf_hours (workspace_id, staff_id, weekday, start_min, end_min) values (${ws.workspaceId}, ${alex!.id}, ${wd}, 540, 720)`;
    await tx`insert into bf_hours (workspace_id, staff_id, weekday, start_min, end_min) values (${ws.workspaceId}, ${alex!.id}, ${wd}, 780, 1020)`;
  }
  await tx`insert into bf_hours (workspace_id, staff_id, weekday, start_min, end_min) values (${ws.workspaceId}, ${alex!.id}, 6, 600, 780)`;
  for (const wd of [2, 3, 4]) {
    await tx`insert into bf_hours (workspace_id, staff_id, weekday, start_min, end_min) values (${ws.workspaceId}, ${priya!.id}, ${wd}, 600, 960)`;
  }

  const today = wallDate(new Date(), TZ);
  await tx`insert into bf_days_off (workspace_id, day, note) values (${ws.workspaceId}, ${addDays(today, 12)}, 'Team offsite')`;

  for (const [offset, time, si, pi, cancelled] of BOOKINGS) {
    let date = addDays(today, offset);
    // Keep demo bookings on open days: move Sunday bookings to Monday.
    if (weekday(date) === 0) date = addDays(date, 1);
    const [h, m] = time.split(":").map(Number) as [number, number];
    const start = zonedToUtc(date, h * 60 + m, TZ);
    const svc = SERVICES[si]!;
    const end = new Date(start.getTime() + svc[2] * 60000);
    const [name, email] = PEOPLE[pi]!;
    // Priya takes some Tue–Thu bookings inside her hours; Alex takes the rest.
    const wd = weekday(date);
    const mins = h * 60 + m;
    const staffId = [2, 3, 4].includes(wd) && mins >= 600 && mins + svc[2] <= 960 && pi % 2 === 1 ? priya!.id : alex!.id;
    // One past booking where the customer did not come.
    const status = cancelled ? "cancelled" : offset === -3 ? "no_show" : "confirmed";
    await tx`insert into bf_bookings (workspace_id, service_id, service_name, starts_at, ends_at, customer_name, customer_email,
        notes, status, source, token, created_at, cancelled_at, staff_id)
      values (${ws.workspaceId}, ${ids[si]!}, ${svc[0]}, ${start}, ${end}, ${name!}, ${email!},
        ${si === 3 ? "Team of 6, remote." : ""}, ${status}, ${pi % 4 === 0 ? "manual" : "online"},
        ${newToken()}, ${new Date(start.getTime() - 5 * 86400_000)}, ${cancelled ? new Date() : null}, ${staffId})`;
  }
  // Two founders already in Thursday's circle (it stays open until 6 people).
  let thu = addDays(today, 1);
  while (weekday(thu) !== 4) thu = addDays(thu, 1);
  for (const [pi, mins] of [[3, 16 * 60], [5, 16 * 60]] as const) {
    const st = zonedToUtc(thu, mins, TZ);
    const [name, email] = PEOPLE[pi]!;
    await tx`insert into bf_bookings (workspace_id, service_id, service_name, starts_at, ends_at, customer_name, customer_email, status, source, token, staff_id)
      values (${ws.workspaceId}, ${ids[4]!}, 'Founders circle', ${st}, ${new Date(st.getTime() + 3600_000)}, ${name!}, ${email!}, 'confirmed', 'online', ${newToken()}, ${alex!.id})`;
  }
  // Mia waits for a Strategy session on the day Chloé has one (the same Sunday → Monday shift as the bookings above).
  let waitDay = addDays(today, 2);
  if (weekday(waitDay) === 0) waitDay = addDays(waitDay, 1);
  await tx`insert into bf_waitlist (workspace_id, service_id, day, name, email) values (${ws.workspaceId}, ${ids[1]!}, ${waitDay}, 'Mia Laurent', 'mia@laurent.studio')`;
  await tx`insert into bf_customers (workspace_id, email, name, created_at)
    select distinct on (lower(customer_email)) workspace_id, lower(customer_email), customer_name, created_at
    from bf_bookings where workspace_id = ${ws.workspaceId} order by lower(customer_email), created_at`;
  await tx`update bf_customers set notes = 'Prefers morning calls. Usually brings a colleague.' where workspace_id = ${ws.workspaceId} and email = 'hannah@brightlabs.io'`;

  // G9: booking questions, a shared room, and a regular who is due to rebook.
  await tx`insert into bf_questions (workspace_id, service_id, label, kind, options, required, position) values
    (${ws.workspaceId}, null, 'What would you like to focus on?', 'text', '{}', false, 0),
    (${ws.workspaceId}, ${ids[1]!}, 'How big is your team?', 'choice', ${["Just me", "2–10", "11–50", "50+"]}, false, 1)`;
  const [room] = await tx`insert into bf_resources (workspace_id, name, kind, quantity) values (${ws.workspaceId}, 'Workshop room', 'room', 1) returning id`;
  await tx`insert into bf_service_resources (service_id, resource_id) values (${ids[3]!}, ${room!.id}), (${ids[4]!}, ${room!.id})`;
  await tx`update bf_bookings set resource_ids = array[${room!.id}]::uuid[] where workspace_id = ${ws.workspaceId} and service_id in (${ids[3]!}, ${ids[4]!})`;
  // Ben has a Design review every 4 weeks; the last was 36 days ago and nothing is booked.
  for (const back of [92, 64, 36]) {
    let d = addDays(today, -back);
    if (weekday(d) === 0) d = addDays(d, 1);
    const st = zonedToUtc(d, 10 * 60, TZ);
    await tx`insert into bf_bookings (workspace_id, service_id, service_name, starts_at, ends_at, customer_name, customer_email, status, source, token, staff_id, created_at)
      values (${ws.workspaceId}, ${ids[2]!}, 'Design review', ${st}, ${new Date(st.getTime() + 30 * 60000)}, 'Ben Carter', 'ben@cartergroup.co.uk', 'confirmed', 'online', ${newToken()}, ${alex!.id}, ${new Date(st.getTime() - 3 * 86400_000)})`;
  }
}
