/**
 * Country eligibility engine (for a candidate living in India). Free, built-in, pure, unit tested.
 * Rule from the plan: never say a role accepts applicants from India without evidence. Every answer
 * carries the sentence it is based on; with no evidence the answer is "unknown", never a guess.
 */

export type Eligibility = "india" | "worldwide" | "region" | "restricted" | "unknown";
export const ELIGIBILITY: Record<Eligibility, { label: string; short: string; open: boolean }> = {
  india: { label: "India-eligible", short: "India named", open: true },
  worldwide: { label: "Worldwide", short: "Hires anywhere", open: true },
  region: { label: "Region includes India", short: "APAC / Asia", open: true },
  restricted: { label: "Restricted", short: "Not open to India", open: false },
  unknown: { label: "Not stated", short: "Check with employer", open: false },
};

export type Signal = { kind: "contract" | "employment" | "eor" | "visa" | "relocation" | "timezone"; text: string };
export type EligibilityResult = { status: Eligibility; evidence: string; reason: string; signals: Signal[] };

/** Sentences (and short lines) of a posting, so evidence can be quoted exactly. */
export function sentences(text: string) {
  return text.replace(/\r\n/g, "\n").split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9])/).map((s) => s.trim()).filter((s) => s.length > 2);
}

const first = (list: string[], re: RegExp) => list.find((s) => re.test(s)) ?? "";

const NOT_INDIA = /\b(not|except|excluding|no)\b[^.]{0,30}\bindia\b|\bindia\b[^.]{0,20}\b(not eligible|excluded)\b/i;
const INDIA = /\bindia\b|\bindian (citizens|applicants|candidates|residents)\b|\bIST\b|\b(bangalore|bengaluru|mumbai|delhi|hyderabad|pune|chennai)\b(?![^.]{0,20}\b(office|on-?site))/i;
const WORLDWIDE = /\b(anywhere in the world|worldwide|world-wide|globally|any country|any location|from anywhere|all countries|location[- ]independent)\b/i;
const REGION = /\b(apac|asia[- ]pacific|asia\b|south asia|asian time ?zones?|gmt\s?\+\s?5:?30|utc\s?\+\s?5:?30)\b/i;
const RESTRICTED = new RegExp([
  "\\b(us|u\\.s\\.|usa|united states|uk|u\\.k\\.|eu|europe|emea|canada|latam|latin america|germany|australia)[- ]?(only|based|residents?)\\b",
  "\\bonly (hire|hiring|accept|consider)[^.]{0,40}\\b(in|from) (the )?(us|usa|united states|uk|eu|europe|canada)\\b",
  "\\b(authori[sz]ed|eligible|permitted|right) to work in (the )?(us|usa|united states|uk|eu|europe|canada|germany|australia)\\b",
  "\\bmust (be )?(based|located|reside|live) in (the )?(?!india)[a-z]",
  "\\b(security clearance|green card|citizenship required)\\b",
  "\\bremote\\s*\\((?:emea|europe|eu|us|usa|uk|north america|americas|latam)\\)",
  "\\bremote\\s*[,—–-]\\s*(?:emea|europe|eu|us|usa|uk|north america|americas|latam)\\b",
].join("|"), "i");
const IN_PERSON = /\b(on-?site|in[- ]office|hybrid|days? in (the )?office)\b/i;

/** Decides eligibility from the location line + posting. Order: India excluded → India named → restricted → worldwide → region → on-site elsewhere → unknown. */
export function checkEligibility(job: { location: string; description: string; remote?: string }): EligibilityResult {
  const all = sentences(`${job.location ? `Location: ${job.location}\n` : ""}${job.description}`);
  const signals = findSignals(all);
  const hit = (re: RegExp) => first(all, re);
  let s: string;
  if ((s = hit(NOT_INDIA))) return { status: "restricted", evidence: s, reason: "The posting excludes India.", signals };
  if ((s = hit(INDIA))) return { status: "india", evidence: s, reason: "The posting names India (or Indian time).", signals };
  if ((s = hit(RESTRICTED))) return { status: "restricted", evidence: s, reason: "Limited to places that do not include India.", signals };
  if ((s = hit(WORLDWIDE))) return { status: "worldwide", evidence: s, reason: "The posting says it hires anywhere.", signals };
  if ((s = hit(REGION))) return { status: "region", evidence: s, reason: "The region named includes India; confirm before applying.", signals };
  if (job.remote === "onsite" || job.remote === "hybrid" || (s = hit(IN_PERSON))) {
    const where = s || hit(/\blocation\b/i) || job.location;
    const reloc = signals.some((x) => x.kind === "relocation");
    return {
      status: "restricted", evidence: where,
      reason: reloc ? "Needs you in the office; relocation support is mentioned." : "Needs you in an office outside India.", signals,
    };
  }
  return { status: "unknown", evidence: "", reason: "The posting does not say where people can work from. Ask before applying.", signals };
}

function findSignals(all: string[]): Signal[] {
  const out: Signal[] = [];
  const add = (kind: Signal["kind"], re: RegExp) => { const s = first(all, re); if (s) out.push({ kind, text: s }); };
  add("contract", /\b(contractors?|contract role|freelance|b2b contract|independent contractor|\d+[- ]month contract|contract,)\b/i);
  add("employment", /\b(full[- ]time employee|permanent (role|position)|employment contract|w-?2)\b/i);
  add("eor", /\b(employer of record|eor)\b/i);
  add("visa", /\b(visa sponsorship|sponsor (a |your )?visa|no (visa )?sponsorship|work permit)\b/i);
  add("relocation", /\brelocat(e|ion)\b/i);
  add("timezone", /\b(overlap|time ?zones?|working hours|core hours|(\d{1,2}(:\d\d)?\s?(am|pm)?\s?[-–]\s?\d{1,2}(:\d\d)?\s?(am|pm)))\b/i);
  return out;
}

// ---------- Time zone overlap ----------

/** Standard offsets (hours from UTC). Daylight saving shifts these by an hour for part of the year. */
const ZONES: [RegExp, number, string][] = [
  [/\b(eastern|et|est|edt|new york)\b/i, -5, "Eastern"], [/\b(central|ct|cst|cdt)\b/i, -6, "Central"],
  [/\b(pacific|pt|pst|pdt|san francisco)\b/i, -8, "Pacific"], [/\b(mountain|mt|mst)\b/i, -7, "Mountain"],
  [/\b(cet|cest|central europe(an)?|berlin|paris)\b/i, 1, "Central European"], [/\b(gmt|utc|london|uk time|bst)\b/i, 0, "UK / UTC"],
  [/\b(ist|india)\b/i, 5.5, "India"], [/\b(sgt|singapore)\b/i, 8, "Singapore"], [/\b(aest|sydney)\b/i, 10, "Sydney"],
];

const toHours = (h: string, m: string | undefined, ap: string | undefined) => {
  let n = Number(h) % 12 + (Number(m ?? 0) / 60);
  if (!ap) n = Number(h) + Number(m ?? 0) / 60;
  else if (/pm/i.test(ap)) n += 12;
  return n;
};
const fmt = (h: number) => {
  const x = ((h % 24) + 24) % 24;
  return `${String(Math.floor(x)).padStart(2, "0")}:${String(Math.round((x % 1) * 60)).padStart(2, "0")}`;
};

/**
 * "Must overlap 9am–5pm Eastern" → that window in IST, and how many of those hours fall in a normal
 * Indian working day stretched to 08:00–23:00 (people often take late calls, rarely after 23:00).
 */
export function timezoneOverlap(text: string, home = { offset: 5.5, label: "IST", from: 8, to: 23 }) {
  const m = text.match(/(\d{1,2})(?::(\d\d))?\s?(am|pm)?\s?(?:-|–|to)\s?(\d{1,2})(?::(\d\d))?\s?(am|pm)?\s*(?:\(?\s*)([a-z ]{2,24})?/i);
  if (!m) return null;
  const zoneText = `${m[7] ?? ""} ${text}`;
  const zone = ZONES.find(([re]) => re.test(m[7] ?? "")) ?? ZONES.find(([re]) => re.test(zoneText));
  if (!zone) return null;
  let start = toHours(m[1]!, m[2], m[3] ?? m[6]);
  let end = toHours(m[4]!, m[5], m[6]);
  if (end <= start) end += 12;
  if (end - start > 16) return null;
  const shift = home.offset - zone[1];
  start += shift; end += shift;
  // Hours of [start, end] that land inside the home window (checking today and the next day).
  let inside = 0;
  for (let h = start; h < end; h += 0.25) {
    const local = ((h % 24) + 24) % 24;
    if (local >= home.from && local < home.to) inside += 0.25;
  }
  return { zone: zone[2], local: `${fmt(start)}–${fmt(end)} ${home.label}`, hours: end - start, inside, fits: inside >= Math.min(4, end - start) };
}
