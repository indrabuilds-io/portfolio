"use client";

import { useEffect, useState } from "react";

/** Shows a time range in the viewer's own time zone (server renders the business zone first). */
export function LocalTime({ iso, endIso, fallbackZone }: { iso: string; endIso: string; fallbackZone: string }) {
  const [zone, setZone] = useState(fallbackZone);
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || fallbackZone), [fallbackZone]);
  const day = new Intl.DateTimeFormat("en", { timeZone: zone, weekday: "long", month: "long", day: "numeric" }).format(new Date(iso));
  const t = new Intl.DateTimeFormat("en", { timeZone: zone, hour: "numeric", minute: "2-digit" });
  const tzName = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "short" }).formatToParts(new Date(iso)).find((p) => p.type === "timeZoneName")?.value;
  return <span>{day}, {t.format(new Date(iso))} – {t.format(new Date(endIso))} ({tzName})</span>;
}
