/**
 * Reorder planning from real sales and the supplier's lead time. Free, built-in, pure, unit tested.
 * "Order by" = the last day to order so new stock arrives before the shelf is empty (with a few safety days).
 */

export const SAFETY_DAYS = 3;
export const COVER_DAYS = 28;

export type Risk = "out" | "late" | "order-now" | "watch" | "ok" | "no-sales";
export type Plan = {
  perDay: number; daysLeft: number | null; stockoutOn: string | null; orderBy: string | null;
  risk: Risk; suggestQty: number; reasons: string[];
};

const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86400_000).toISOString().slice(0, 10);
const fmt = (d: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(d));
const r1 = (n: number) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);

export function plan(
  p: { on_hand: number; incoming: number; sold_30: number; reorder_point: number; reorder_qty: number; lead_days: number | null },
  today: string,
): Plan {
  const perDay = p.sold_30 / 30;
  const lead = p.lead_days ?? 7;
  const reasons: string[] = [];
  const minQty = Math.max(p.reorder_qty, 1);
  if (perDay === 0) {
    const out = p.on_hand <= 0;
    return {
      perDay, daysLeft: null, stockoutOn: null, orderBy: null, risk: out ? "out" : "no-sales",
      suggestQty: out && p.incoming === 0 ? minQty : 0,
      reasons: [out ? "Out of stock, and nothing sold in the last 30 days." : "Nothing sold in the last 30 days."],
    };
  }
  const daysLeft = Math.max(0, p.on_hand) / perDay;
  const stockoutOn = addDays(today, Math.floor(daysLeft));
  const orderBy = addDays(stockoutOn, -(lead + SAFETY_DAYS));
  // Units needed to cover the lead time, safety days and four more weeks, minus what is here or on its way.
  const need = Math.ceil(perDay * (lead + SAFETY_DAYS + COVER_DAYS)) - Math.max(0, p.on_hand) - p.incoming;
  const suggestQty = need > 0 ? Math.max(need, p.reorder_qty) : 0;
  reasons.push(`Sells about ${r1(perDay)} a day; ${Math.max(0, p.on_hand)} on hand ${p.on_hand <= 0 ? "now" : `lasts about ${Math.floor(daysLeft)} day${Math.floor(daysLeft) === 1 ? "" : "s"}`}.`);
  reasons.push(`The supplier takes ${lead} day${lead === 1 ? "" : "s"} to deliver.`);
  const covered = p.incoming > 0 && (Math.max(0, p.on_hand) + p.incoming) / perDay >= lead + SAFETY_DAYS;
  let risk: Risk;
  if (p.on_hand <= 0) risk = "out";
  else if (covered) { risk = "ok"; reasons.push(`${p.incoming} on the way covers the wait.`); }
  else if (orderBy < today) { risk = "late"; reasons.push(`Should have been ordered by ${fmt(orderBy)}: it will run out before new stock can arrive.`); }
  else if (orderBy <= addDays(today, 3)) { risk = "order-now"; reasons.push(`Order by ${fmt(orderBy)} to avoid running out.`); }
  else if (orderBy <= addDays(today, 14)) { risk = "watch"; reasons.push(`Order by ${fmt(orderBy)}.`); }
  else risk = "ok";
  if (suggestQty > 0 && risk !== "ok") reasons.push(`Suggested order: ${suggestQty} (covers delivery time plus 4 weeks of sales${p.incoming ? `, after the ${p.incoming} on the way` : ""}).`);
  return { perDay, daysLeft, stockoutOn, orderBy, risk, suggestQty: risk === "ok" ? 0 : suggestQty, reasons };
}

export const RISK_LABEL: Record<Risk, string> = {
  out: "Out of stock", late: "Order is late", "order-now": "Order now", watch: "Order soon", ok: "OK", "no-sales": "No recent sales",
};
export const riskRank = (r: Risk) => ["out", "late", "order-now", "watch", "no-sales", "ok"].indexOf(r);
