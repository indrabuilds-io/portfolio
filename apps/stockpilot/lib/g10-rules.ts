/**
 * G10 rules (pure, unit tested): product variants, barcodes, demand trend.
 * A variant is its own product row (own SKU, own stock) with parent_id set, so orders, counts
 * and the stock ledger work unchanged. The parent groups them and holds no stock of its own.
 */

export const MAX_OPTIONS = 3;
export const MAX_VALUES = 20;
export const MAX_COMBOS = 50;

export type Options = Record<string, string>;

/** "Size: S, M, L; Colour: Red, Blue" → [["Size", ["S","M","L"]], ["Colour", ["Red","Blue"]]] */
export function parseOptions(text: string): { error: string } | { options: [string, string[]][] } {
  const groups = text.split(/[;\n]/).map((g) => g.trim()).filter(Boolean);
  if (!groups.length) return { error: "Write the options, for example: Size: S, M, L; Colour: Red, Blue" };
  if (groups.length > MAX_OPTIONS) return { error: `Use at most ${MAX_OPTIONS} options (for example size, colour, material).` };
  const out: [string, string[]][] = [];
  for (const g of groups) {
    const i = g.indexOf(":");
    if (i < 1) return { error: `"${g.slice(0, 40)}" needs a name and values, like Size: S, M, L` };
    const name = g.slice(0, i).trim().slice(0, 30);
    const values = [...new Set(g.slice(i + 1).split(",").map((v) => v.trim().slice(0, 30)).filter(Boolean))];
    if (!values.length) return { error: `${name} has no values.` };
    if (values.length > MAX_VALUES) return { error: `${name} has more than ${MAX_VALUES} values.` };
    if (out.some(([n]) => n.toLowerCase() === name.toLowerCase())) return { error: `${name} is listed twice.` };
    out.push([name, values]);
  }
  const count = out.reduce((a, [, v]) => a * v.length, 1);
  if (count > MAX_COMBOS) return { error: `That makes ${count} variants; the limit is ${MAX_COMBOS} per product.` };
  return { options: out };
}

/** Every combination, in the order written: S/Red, S/Blue, M/Red, … */
export function combos(options: [string, string[]][]): Options[] {
  let list: Options[] = [{}];
  for (const [name, values] of options) list = list.flatMap((c) => values.map((v) => ({ ...c, [name]: v })));
  return list;
}

export const variantLabel = (o: Options) => Object.values(o).join(" / ");

/** Same options regardless of key order or letter case. */
export const sameOptions = (a: Options, b: Options) => {
  const norm = (o: Options) => JSON.stringify(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v.toLowerCase()]).sort());
  return norm(a) === norm(b);
};

export function variantSku(parentSku: string, o: Options) {
  const part = Object.values(o).map((v) => v.toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 8)).filter(Boolean).join("-");
  return `${parentSku}-${part || "V"}`.slice(0, 40);
}

// ---------- Barcodes ----------

export type BarcodeCheck = { code: string; kind: "EAN-13" | "UPC-A" | "EAN-8" | "other"; ok: boolean; error?: string };

/** GS1 check digit: weights 3,1,3,1… from the right, excluding the check digit itself. */
export function gs1CheckDigit(body: string) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10;
}

/**
 * Cleans a typed or scanned code. 8, 12 and 13 digit codes are retail barcodes and must have the right
 * check digit (a mistyped digit is caught here). Other codes (letters, own labels) are accepted as they are.
 */
export function checkBarcode(raw: string): BarcodeCheck {
  const code = raw.replace(/[\s-]/g, "").slice(0, 48);
  if (!code) return { code, kind: "other", ok: true };
  if (!/^[0-9A-Za-z.]+$/.test(code)) return { code, kind: "other", ok: false, error: "A barcode can only use letters, digits and dots." };
  const kind = /^\d{13}$/.test(code) ? "EAN-13" : /^\d{12}$/.test(code) ? "UPC-A" : /^\d{8}$/.test(code) ? "EAN-8" : "other";
  if (kind === "other") return { code, kind, ok: true };
  const want = gs1CheckDigit(code.slice(0, -1));
  if (Number(code.at(-1)) !== want) return { code, kind, ok: false, error: `This ${kind} barcode's last digit should be ${want}. Check it was typed or scanned correctly.` };
  return { code, kind, ok: true };
}

/** A valid EAN-13 from a 12-digit body (used by the demo data). */
export const ean13 = (body12: string) => body12 + gs1CheckDigit(body12);

// ---------- Demand trend ----------

export const TREND_WEEKS = 12;
export type Trend = "rising" | "falling" | "steady" | "new" | "no-sales";
export const TREND_LABEL: Record<Trend, string> = { rising: "Rising", falling: "Falling", steady: "Steady", new: "New demand", "no-sales": "No sales" };

const DAY = 86400_000;
/** Monday 00:00 UTC of the week holding `d`. */
export const weekStart = (d: Date) => {
  const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;
};

/** Units shipped per week, oldest first, the last entry being this (partial) week. Weeks with no sales are 0. */
export function weeklySeries(rows: { week: Date | string; qty: number }[], today: Date, weeks = TREND_WEEKS) {
  const end = weekStart(today);
  const out = new Array<number>(weeks).fill(0);
  for (const r of rows) {
    const i = weeks - 1 - Math.round((end - weekStart(new Date(r.week))) / (7 * DAY));
    if (i >= 0 && i < weeks) out[i]! += Number(r.qty);
  }
  return out;
}

/**
 * Compares the last 4 full weeks with the 4 before them (this partial week is left out, so a
 * Monday never looks like a collapse). ±20% or more counts as a change.
 */
export function demandTrend(series: number[]) {
  const full = series.slice(0, -1);
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const last = sum(full.slice(-4));
  const prev = sum(full.slice(-8, -4));
  const perWeek = Math.round((last / 4) * 10) / 10;
  let trend: Trend;
  let change: number | null = null;
  if (last === 0 && prev === 0) trend = "no-sales";
  else if (prev === 0) trend = "new";
  else {
    change = Math.round(((last - prev) / prev) * 100);
    trend = change >= 20 ? "rising" : change <= -20 ? "falling" : "steady";
  }
  const reasons = [
    `${last} sold in the last 4 full weeks, ${prev} in the 4 weeks before.`,
    trend === "rising" ? `Up ${change}%: check the reorder point is still high enough.`
      : trend === "falling" ? `Down ${Math.abs(change!)}%: order less next time, or look at why.`
      : trend === "new" ? "Sales started recently, so there is not enough history to compare yet."
      : trend === "no-sales" ? "Nothing shipped in 8 weeks." : "About the same as before.",
  ];
  return { trend, change, last4: last, prev4: prev, perWeek, reasons };
}
