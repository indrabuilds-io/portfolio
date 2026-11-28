/**
 * Reads a pasted job posting or a CSV row into structured fields. Free, built-in, pure, unit tested.
 * Nothing is fetched from the web: the person pastes the text and (optionally) the link to the original.
 */

/** Canonical skill → patterns that mean it. Word-boundary matched, case-insensitive. */
export const SKILLS: [string, RegExp][] = [
  ["TypeScript", /\btypescript\b|(?<![.\w])ts\b(?=[\s,/)])/i],
  ["JavaScript", /\bjavascript\b|\bes6\b|(?<![.\w])js\b(?=[\s,/)])/i],
  ["React", /\breact(\.js|js)?\b(?!\s*native)/i],
  ["React Native", /\breact\s*native\b/i],
  ["Next.js", /\bnext\.?js\b|\bnextjs\b/i],
  ["Node.js", /\bnode(\.js|js)?\b/i],
  ["Vue", /\bvue(\.js|js)?\b/i],
  ["Angular", /\bangular\b/i],
  ["HTML & CSS", /\bhtml5?\b|\bcss3?\b/i],
  ["Tailwind CSS", /\btailwind\b/i],
  ["PostgreSQL", /\bpostgre(s|sql)\b/i],
  ["SQL", /\bsql\b/i],
  ["MySQL", /\bmysql\b/i],
  ["MongoDB", /\bmongo(db)?\b/i],
  ["Redis", /\bredis\b/i],
  ["Supabase", /\bsupabase\b/i],
  ["Prisma", /\bprisma\b/i],
  ["GraphQL", /\bgraphql\b/i],
  ["REST APIs", /\brest(ful)?\s*(api|apis|services)?\b|\bapi design\b/i],
  ["Python", /\bpython\b/i],
  ["Django", /\bdjango\b/i],
  ["FastAPI", /\bfastapi\b/i],
  ["Go", /\bgolang\b|\bgo\b(?=\s*(developer|engineer|backend|services|,|\)|\/))/i],
  ["Java", /\bjava\b(?!script)/i],
  ["Ruby on Rails", /\brails\b|\bruby\b/i],
  ["PHP", /\bphp\b|\blaravel\b/i],
  ["AWS", /\baws\b|\bamazon web services\b/i],
  ["GCP", /\bgcp\b|\bgoogle cloud\b/i],
  ["Azure", /\bazure\b/i],
  ["Vercel", /\bvercel\b/i],
  ["Docker", /\bdocker\b|\bcontainers?\b/i],
  ["Kubernetes", /\bkubernetes\b|\bk8s\b/i],
  ["CI/CD", /\bci\s*\/\s*cd\b|\bgithub actions\b|\bcontinuous integration\b/i],
  ["Git", /\bgit(hub|lab)?\b/i],
  ["Testing", /\bunit tests?\b|\btesting\b|\bjest\b|\bvitest\b|\bcypress\b|\bplaywright\b|\be2e\b/i],
  ["Playwright", /\bplaywright\b/i],
  ["LLM / AI APIs", /\bllms?\b|\bopenai\b|\banthropic\b|\bclaude\b|\bgpt-?\d?\b|\bgenerative ai\b|\bai features?\b|\bprompt/i],
  ["RAG", /\brag\b|\bretrieval[- ]augmented\b|\bvector (db|database|search)\b|\bembeddings?\b/i],
  ["Auth & security", /\boauth\b|\bauthentication\b|\bsso\b|\bsecurity\b/i],
  ["Accessibility", /\baccessibility\b|\ba11y\b|\bwcag\b/i],
  ["Stripe / payments", /\bstripe\b|\bpayments?\b/i],
];

export function detectSkills(text: string) {
  return SKILLS.filter(([, re]) => re.test(text)).map(([name]) => name);
}

export type Remote = "remote" | "hybrid" | "onsite" | "unknown";
export type Seniority = "intern" | "junior" | "mid" | "senior" | "lead" | "unknown";
export type ParsedJob = {
  title: string; company: string; location: string; remote: Remote; salary: string; seniority: Seniority;
  min_years: number | null; skills: string[]; description: string;
};

const field = (text: string, names: string) => {
  const m = text.match(new RegExp(`^\\s*(?:${names})\\s*[:\\-–]\\s*(.+)$`, "im"));
  return m ? m[1]!.trim() : "";
};

export function detectRemote(text: string): Remote {
  if (/\bhybrid\b/i.test(text)) return "hybrid";
  if (/\b(fully |100% )?remote\b|\bwork from (home|anywhere)\b|\bdistributed team\b/i.test(text)) return "remote";
  if (/\bon[- ]?site\b|\bin[- ]office\b|\bin the office\b|\brelocat/i.test(text)) return "onsite";
  return "unknown";
}

export function detectSeniority(title: string, text: string): Seniority {
  const t = `${title}`.toLowerCase();
  const pick = (s: string): Seniority =>
    /\bintern(ship)?\b/.test(s) ? "intern" : /\b(junior|jr\.?|entry[- ]level|graduate)\b/.test(s) ? "junior"
      : /\b(lead|principal|staff|head of)\b/.test(s) ? "lead" : /\b(senior|sr\.?)\b/.test(s) ? "senior"
        : /\b(mid[- ]?level|intermediate)\b/.test(s) ? "mid" : "unknown";
  const fromTitle = pick(t);
  return fromTitle !== "unknown" ? fromTitle : pick(text.toLowerCase().slice(0, 600));
}

/** "3+ years", "at least 2 years", "2–4 years of experience" → the minimum. */
export function minYears(text: string): number | null {
  const m = text.match(/(?:at least |minimum (?:of )?)?(\d{1,2})(?:\s*(?:-|–|to)\s*\d{1,2})?\s*\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+(?:professional|relevant|hands-on|commercial|working))?\s+experience/i)
    ?? text.match(/experience\s*(?:of|:)?\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)/i);
  return m ? Number(m[1]) : null;
}

/** Salary as written ("$90k–$120k", "€60,000 - €75,000", "₹18–24 LPA", "USD 4,000/month"). Never guessed. */
export function detectSalary(text: string) {
  const cur = "(?:\\$|€|£|₹|usd|eur|gbp|inr|cad|aud)\\s?";
  const num = "\\d[\\d,.]*\\s?(?:k|K|lpa|LPA|lakh)?";
  const m = text.match(new RegExp(`${cur}${num}(?:\\s?(?:-|–|to)\\s?(?:${cur})?${num})?(?:\\s?(?:/|per)\\s?(?:year|yr|month|mo|hour|hr|annum))?`, "i"));
  return m ? m[0].trim() : "";
}

/**
 * Reads a pasted posting. Title: "Title:" line, else the first line. Company: "Company:" line, or "… at Company" /
 * "Company is hiring" / "Title — Company" in the first lines. Location: "Location:" line.
 */
export function parseJobPosting(raw: string): ParsedJob {
  const text = raw.replace(/\r\n/g, "\n").replace(/\u0000/g, "").trim().slice(0, 30000);
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  let title = field(text, "job title|title|role|position");
  let company = field(text, "company|employer|organisation|organization");
  const first = lines[0] ?? "";
  if (!title) {
    const at = first.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
    const dash = first.match(/^(.+?)\s+[—–|-]\s+(.+)$/);
    if (at) { title = at[1]!; company ||= at[2]!; }
    else if (dash) { title = dash[1]!; company ||= dash[2]!; }
    else title = first;
  }
  if (!company) {
    const hiring = text.match(/^\s*([A-Z][\w&.' -]{1,40}?)\s+is (?:hiring|looking for)\b/m);
    if (hiring) company = hiring[1]!;
  }
  const location = field(text, "location|based in|where");
  return {
    title: title.replace(/[*#]/g, "").trim().slice(0, 160),
    company: company.replace(/[*#]/g, "").trim().slice(0, 120),
    location: location.slice(0, 160),
    remote: detectRemote(`${location}\n${text}`),
    salary: detectSalary(text).slice(0, 80),
    seniority: detectSeniority(title, text),
    min_years: minYears(text),
    skills: detectSkills(text),
    description: text,
  };
}

/** Same job twice (pasted again, or from another source): same company + title, ignoring case, punctuation and "Sr."/"Senior". */
export function fingerprint(company: string, title: string) {
  const norm = (s: string) => s.toLowerCase().replace(/\bsr\.?\b/g, "senior").replace(/\bjr\.?\b/g, "junior").replace(/[^a-z0-9]+/g, " ").trim();
  return `${norm(company)}|${norm(title)}`;
}

/** Only http(s) links are kept; anything else (javascript:, data:) is dropped. */
export function safeUrl(u: string) {
  try {
    const url = new URL(u.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString().slice(0, 500) : "";
  } catch {
    return "";
  }
}

// ---------- CSV ----------

/** RFC 4180 CSV: quoted fields, "" escapes, commas and new lines inside quotes. Also reads ; or tab separated files. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0]!;
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const COLS: Record<string, string[]> = {
  title: ["title", "job title", "position", "role", "job"],
  company: ["company", "employer", "company name", "organization", "organisation"],
  url: ["url", "link", "job url", "job link", "apply url", "source"],
  location: ["location", "country", "where"],
  description: ["description", "job description", "details", "summary", "text"],
  salary: ["salary", "pay", "compensation"],
};

/** Maps CSV rows to jobs by header names (any order, common names). Rows without a title or company are listed as skipped. */
export function csvToJobs(rows: string[][]) {
  if (rows.length < 2) return { jobs: [], skipped: [] as number[], error: "The file needs a header row and at least one job." };
  const head = rows[0]!.map((h) => h.trim().toLowerCase());
  const idx = Object.fromEntries(Object.entries(COLS).map(([k, names]) => [k, head.findIndex((h) => names.includes(h))])) as Record<keyof typeof COLS, number>;
  if (idx.title < 0 || idx.company < 0) return { jobs: [], skipped: [], error: "Add columns named “title” and “company” (a link, location and description are optional)." };
  const jobs: (ParsedJob & { url: string })[] = [];
  const skipped: number[] = [];
  for (const [i, r] of rows.slice(1, 501).entries()) {
    const get = (k: keyof typeof COLS) => (idx[k] >= 0 ? (r[idx[k]] ?? "").trim() : "");
    if (!get("title") || !get("company")) { skipped.push(i + 2); continue; }
    const description = get("description");
    const all = `${get("title")}\n${get("location")}\n${get("salary")}\n${description}`;
    jobs.push({
      title: get("title").slice(0, 160), company: get("company").slice(0, 120), location: get("location").slice(0, 160),
      remote: detectRemote(all), salary: (get("salary") || detectSalary(description)).slice(0, 80),
      seniority: detectSeniority(get("title"), description), min_years: minYears(description), skills: detectSkills(all),
      description: description.slice(0, 30000), url: safeUrl(get("url")),
    });
  }
  return { jobs, skipped, error: null };
}
