/**
 * Listing warning signs and feed-file reading. Free, built-in, pure, unit tested.
 * Warnings quote the text that triggered them; they are signals to check, not verdicts.
 * Feeds are read from a file the person downloaded themselves: the server never fetches job sites.
 */

export type Warning = { level: "high" | "medium"; title: string; evidence: string };

const RULES: [Warning["level"], string, RegExp][] = [
  ["high", "Asks you to pay", /\b(registration|training|starter kit|application|processing|onboarding|equipment)\s+(fee|deposit|cost)\b|\bpay (a|the|us)\b[^.]{0,30}\b(fee|deposit)\b|\brefundable deposit\b/i],
  ["high", "Pay in crypto or gift cards", /\b(paid|payment|salary|pay)\b[^.]{0,40}\b(crypto|bitcoin|btc|usdt|gift cards?)\b/i],
  ["high", "Contact only through a chat app", /\b(contact|message|reach|text|apply)\b[^.]{0,40}\b(telegram|whatsapp|signal|wechat)\b|\b(telegram|whatsapp)\b[^.]{0,20}\b(only|@|\+\d)/i],
  ["high", "Asks for private details early", /\b(bank (account|details)|passport (number|copy)|social security|ssn|aadhaar|pan card|credit card)\b/i],
  ["high", "Money-handling tasks", /\b(deposit (a |the )?checks?|cash (a |the )?checks?|reship(ping)?|forward (packages|parcels)|money transfers? for)\b/i],
  ["medium", "No interview", /\b(no interview|without (an )?interview|hired (on the spot|immediately) without)\b/i],
  ["medium", "Pay that sounds too good", /\b(earn|make)\s+(up to\s+)?[$€£₹]\s?\d[\d,]*\s*(\+\s*)?(per|a|\/)\s*(day|week)\b|\b(easy money|get rich|no experience needed[^.]{0,40}[$€£₹]\s?\d{3,})\b/i],
  ["medium", "Pressure to hurry", /\b(limited (spots|slots|seats)|act (now|fast)|apply within \d+ hours|only \d+ (spots|positions) left|urgent(ly)? hiring[^.]{0,20}today)\b/i],
  ["medium", "Personal email address for hiring", /\b[\w.+-]+@(gmail|yahoo|outlook|hotmail|proton(mail)?|aol|icloud)\.[a-z.]+\b/i],
  ["medium", "Company not named", /\b(confidential client|undisclosed company|our client \(confidential\)|company name withheld)\b/i],
];

export function listingWarnings(job: { company: string; description: string; salary?: string }): Warning[] {
  const text = `${job.salary ?? ""}\n${job.description}`;
  const sentences = text.replace(/\r\n/g, "\n").split(/\n+|(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const out: Warning[] = [];
  for (const [level, title, re] of RULES) {
    const s = sentences.find((x) => re.test(x));
    if (s) out.push({ level, title, evidence: s.slice(0, 240) });
  }
  if (!job.company.trim()) out.push({ level: "medium", title: "Company not named", evidence: "" });
  if (job.description.trim().length > 0 && job.description.trim().length < 80) out.push({ level: "medium", title: "Very little detail", evidence: job.description.trim() });
  // Same title twice (e.g. personal email + company not named both found) is shown once.
  return [...new Map(out.map((w) => [w.title, w])).values()].sort((a, b) => (a.level === b.level ? 0 : a.level === "high" ? -1 : 1));
}

// ---------- Feed files (RSS 2.0 / Atom) ----------

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export function decode(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
      e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m);
}

/** HTML in a feed description → plain text with line breaks. Scripts and styles are dropped with their content. */
export function htmlToText(html: string) {
  return decode(decode(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(br|\/p|\/li|\/h\d|\/div)\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, ""))
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1]!.trim() : "";
};

export type FeedItem = { title: string; link: string; description: string; published: string | null };

/** Reads RSS <item> or Atom <entry> elements. Up to 300 items; anything without a title is skipped. */
export function parseFeed(xml: string): FeedItem[] {
  if (/<!DOCTYPE[^>]*\[/i.test(xml)) return []; // no inline DTDs (entity tricks)
  const blocks = xml.match(/<(item|entry)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi) ?? [];
  const out: FeedItem[] = [];
  for (const b of blocks.slice(0, 300)) {
    const title = htmlToText(tag(b, "title"));
    if (!title) continue;
    const atomLink = b.match(/<link[^>]*href="([^"]+)"/i)?.[1];
    const link = decode(atomLink ?? tag(b, "link")).trim();
    const description = htmlToText(tag(b, "description") || tag(b, "content") || tag(b, "summary") || tag(b, "content:encoded"));
    const dateText = tag(b, "pubDate") || tag(b, "updated") || tag(b, "published");
    const t = Date.parse(decode(dateText));
    out.push({ title: title.slice(0, 300), link, description: description.slice(0, 30000), published: Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10) });
  }
  return out;
}

/** "Role at Company", "Company: Role", "Role — Company" or "Role | Company"; else the company is unknown. */
export function splitFeedTitle(title: string) {
  let m: RegExpMatchArray | null;
  if ((m = title.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i))) return { title: m[1]!.trim(), company: m[2]!.trim() };
  if ((m = title.match(/^([^:]{2,60}):\s+(.+)$/))) return { title: m[2]!.trim(), company: m[1]!.trim() };
  if ((m = title.match(/^(.+?)\s+[—–|]\s+(.+)$/))) return { title: m[1]!.trim(), company: m[2]!.trim() };
  return { title: title.trim(), company: "" };
}
