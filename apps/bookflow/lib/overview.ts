import "server-only";
import { sql } from "@p10/core/db.ts";
import { weekday } from "./tz.ts";

/**
 * U5 dashboard data (UI/UX plan part 6, BookFlow): resources, i.e. how full each person's week is.
 * Open time = their working hours on each day of the shown week that is not a day off; booked = confirmed bookings.
 */
export async function staffLoad(ws: string, from: Date, to: Date, days: string[], off: Set<string>) {
  const staff = await sql()`select id, name, color from bf_staff where workspace_id = ${ws} and active order by position, created_at`;
  const hours = await sql()`select staff_id, weekday, sum(end_min - start_min)::int as mins from bf_hours
    where workspace_id = ${ws} and staff_id is not null group by staff_id, weekday`;
  const booked = await sql()`select staff_id, coalesce(sum(extract(epoch from (least(ends_at, ${to}) - greatest(starts_at, ${from}))) / 60), 0)::int as mins
    from bf_bookings where workspace_id = ${ws} and status = 'confirmed' and starts_at < ${to} and ends_at > ${from} and staff_id is not null group by staff_id`;
  const open = (id: string) => days.filter((d) => !off.has(d))
    .reduce((n, d) => n + ((hours.find((h) => h.staff_id === id && h.weekday === weekday(d))?.mins as number | undefined) ?? 0), 0);
  return staff.map((p) => {
    const o = open(p.id as string), b = (booked.find((x) => x.staff_id === p.id)?.mins as number | undefined) ?? 0;
    return { id: p.id as string, name: p.name as string, color: p.color as string, bookedMin: b, openMin: o, pct: o ? Math.min(100, Math.round((b / o) * 100)) : 0 };
  });
}

/** Rooms and equipment: hours reserved this week by confirmed bookings (they have no working hours of their own, so no %). */
export async function resourceLoad(ws: string, from: Date, to: Date) {
  const rows = await sql()`select r.id, r.name, r.kind,
      coalesce(sum(extract(epoch from (least(b.ends_at, ${to}) - greatest(b.starts_at, ${from}))) / 60), 0)::int as mins, count(b.id)::int as n
    from bf_resources r left join bf_bookings b on b.workspace_id = r.workspace_id and r.id = any(b.resource_ids)
      and b.status = 'confirmed' and b.starts_at < ${to} and b.ends_at > ${from}
    where r.workspace_id = ${ws} and r.active group by r.id, r.name, r.kind order by mins desc, r.name limit 4`;
  return rows as unknown as { id: string; name: string; kind: "room" | "equipment"; mins: number; n: number }[];
}
