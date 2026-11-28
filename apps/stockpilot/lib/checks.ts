/**
 * Batches (first-expiring-first-out), expiry state, stock-count differences, unusual stock changes and
 * supplier performance. Free, built-in, pure, unit tested.
 */

export type Bucket = { batch_id: string | null; expires_on: string | null; on_hand: number };

/**
 * Takes `qty` from stock buckets, earliest expiry first; stock without a batch goes last.
 * Returns the split, or null when there is not enough.
 */
export function fefo(buckets: Bucket[], qty: number) {
  const order = [...buckets].filter((b) => b.on_hand > 0)
    .sort((a, b) => (a.expires_on ?? "9999-12-31").localeCompare(b.expires_on ?? "9999-12-31") || (a.batch_id === null ? 1 : 0) - (b.batch_id === null ? 1 : 0));
  const out: { batch_id: string | null; qty: number }[] = [];
  let left = qty;
  for (const b of order) {
    if (left <= 0) break;
    const take = Math.min(left, b.on_hand);
    out.push({ batch_id: b.batch_id, qty: take });
    left -= take;
  }
  return left > 0 ? null : out;
}

export type Expiry = "expired" | "soon" | "ok" | "none";
export function expiryState(expiresOn: string | null, today: string, soonDays = 30): Expiry {
  if (!expiresOn) return "none";
  const d = Math.round((Date.parse(expiresOn) - Date.parse(today)) / 86400_000);
  return d < 0 ? "expired" : d <= soonDays ? "soon" : "ok";
}

// ---------- Stock count ----------

export type CountLine = { product_id: string; name: string; counted: number | null; ledger: number; cost_cents: number };

/** Differences between what was counted and what the ledger says. Lines left blank are not counted. */
export function countDiffs(lines: CountLine[]) {
  const counted = lines.filter((l) => l.counted !== null);
  const diffs = counted.filter((l) => l.counted !== l.ledger).map((l) => ({ ...l, diff: l.counted! - l.ledger, value_cents: (l.counted! - l.ledger) * l.cost_cents }));
  return {
    counted: counted.length, matching: counted.length - diffs.length, diffs: diffs.sort((a, b) => Math.abs(b.value_cents) - Math.abs(a.value_cents)),
    missing: diffs.filter((d) => d.diff < 0).reduce((a, d) => a - d.diff, 0),
    extra: diffs.filter((d) => d.diff > 0).reduce((a, d) => a + d.diff, 0),
    net_value_cents: diffs.reduce((a, d) => a + d.value_cents, 0),
  };
}

// ---------- Unusual changes ----------

export type Move = { product_id: string; name: string; qty: number; kind: string; reason: string; created_at: Date | string; on_hand_before: number };
export type Alert = { product_id: string; name: string; level: "high" | "medium"; text: string };

/**
 * Flags, over the given movements (e.g. last 30 days):
 *  - a single adjustment that removes 20%+ of the stock it had (and at least 5 units);
 *  - three or more stock removals by adjustment for the same product (repeated losses);
 *  - a shipment 3× bigger than that product's usual shipment (and at least 10 units).
 */
export function unusualChanges(moves: Move[]): Alert[] {
  const out: Alert[] = [];
  const by = new Map<string, Move[]>();
  for (const m of moves) by.set(m.product_id, [...(by.get(m.product_id) ?? []), m]);
  for (const [, list] of by) {
    const name = list[0]!.name;
    const pid = list[0]!.product_id;
    for (const m of list) {
      if (m.kind === "adjust" && m.qty < 0 && -m.qty >= 5 && m.on_hand_before > 0 && -m.qty / m.on_hand_before >= 0.2)
        out.push({ product_id: pid, name, level: "high", text: `${-m.qty} removed in one adjustment (${Math.round((-m.qty / m.on_hand_before) * 100)}% of the stock): “${m.reason}”.` });
    }
    const losses = list.filter((m) => m.kind === "adjust" && m.qty < 0);
    if (losses.length >= 3) out.push({ product_id: pid, name, level: "medium", text: `${losses.length} stock removals by adjustment, ${losses.reduce((a, m) => a - m.qty, 0)} units in total. Worth checking how it is stored or counted.` });
    const ships = list.filter((m) => m.kind === "ship").map((m) => -m.qty);
    if (ships.length >= 3) {
      const sorted = [...ships].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)]!;
      const big = ships.filter((q) => q >= 10 && q >= 3 * median);
      if (big.length) out.push({ product_id: pid, name, level: "medium", text: `A shipment of ${Math.max(...big)} when ${median} is usual. Check the order, or plan for more demand.` });
    }
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "high" ? -1 : 1));
}

// ---------- Supplier performance ----------

export type Delivery = { opened_at: Date | string; expected_on: string | null; done_at: Date | string };

/** On-time share (received on or before the expected day) and actual delivery days vs the promised lead time. */
export function supplierPerformance(deliveries: Delivery[], promisedDays: number) {
  if (!deliveries.length) return { orders: 0, onTimePct: null as number | null, avgDays: null as number | null, lateDays: 0, summary: "No received orders yet." };
  const day = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
  const days = deliveries.map((d) => Math.round((Date.parse(day(d.done_at)) - Date.parse(day(d.opened_at))) / 86400_000));
  const withDate = deliveries.filter((d) => d.expected_on);
  const late = withDate.filter((d) => day(d.done_at) > d.expected_on!);
  const onTimePct = withDate.length ? Math.round(((withDate.length - late.length) / withDate.length) * 100) : null;
  const avgDays = Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10;
  const lateDays = late.length ? Math.round(late.reduce((a, d) => a + (Date.parse(day(d.done_at)) - Date.parse(d.expected_on!)) / 86400_000, 0) / late.length) : 0;
  const parts = [`${deliveries.length} order${deliveries.length === 1 ? "" : "s"} received${onTimePct !== null ? `, ${onTimePct}% on time` : ""}.`];
  parts.push(`Takes ${avgDays} days on average (promises ${promisedDays}).`);
  if (late.length) parts.push(`Late orders arrived ${lateDays} day${lateDays === 1 ? "" : "s"} after the expected date.`);
  if (avgDays > promisedDays + 1) parts.push(`Plan with ${Math.ceil(avgDays)} days, not ${promisedDays}.`);
  return { orders: deliveries.length, onTimePct, avgDays, lateDays, summary: parts.join(" ") };
}
