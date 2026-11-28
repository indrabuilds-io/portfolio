/**
 * Built-in ticket insights: summary, category, priority advice, similar tickets and repeated questions.
 * Free (no AI key), pure functions, unit tested. Claude can replace summary/category/priority when a key is set.
 */
import { rankArticles, stems } from "./kb-match.ts";
import type { Priority } from "./schema.ts";

export const CATEGORIES = ["billing", "bug", "account", "how-to", "feature-request", "integration", "other"] as const;
export type Category = (typeof CATEGORIES)[number];
export const isCategory = (v: unknown): v is Category => CATEGORIES.includes(v as Category);
export const CATEGORY_LABEL: Record<Category, string> = {
  billing: "Billing", bug: "Bug", account: "Account & sign-in", "how-to": "How-to question",
  "feature-request": "Feature request", integration: "Integration", other: "Other",
};

// Checked in this order; the first list with a hit wins.
const CATEGORY_WORDS: [Category, RegExp][] = [
  ["feature-request", /\b(feature request|any plans|would love|could you add|please add|dark mode|wish)\b/i],
  ["billing", /\b(invoice|charged?|refund|billing|payment|plan|price|pricing|subscription|card|receipt)\b/i],
  ["account", /\b(log ?in|sign ?in|password|locked|account|admin|2fa|two-factor|welcome email|invite)\b/i],
  ["integration", /\b(integration|sync|syncing|google calendar|slack|zapier|webhook|api)\b/i],
  ["bug", /\b(bug|error|broken|missing|empty|wrong|crash|fails?|failing|not working|stopped|slow|429)\b/i],
  ["how-to", /\b(how do i|how can i|how to|where (do|can) i|is there a way|help importing|need help)\b/i],
];

export function classify(text: string): Category {
  for (const [cat, re] of CATEGORY_WORDS) if (re.test(text)) return cat;
  return "other";
}

const URGENT = /\b(whole team|everyone|all users|blocked|outage|is down|site down|charged twice|double charged|data loss|security|hacked|cannot access|can'?t access|locked out|account is locked|asap|urgent)\b/i;
const HIGH = /\b(error|broken|not working|stopped|failing|fails|deadline|month-end|closing|production|429|missing)\b/i;

/** Priority advice with the words that caused it, so the agent can judge it. */
export function recommendPriority(text: string): { priority: Priority; reason: string } {
  const hits = (re: RegExp) => [...new Set((text.match(new RegExp(re.source, "gi")) ?? []).map((w) => w.toLowerCase()))];
  const u = hits(URGENT);
  if (u.length) return { priority: "urgent", reason: `Mentions ${quoteList(u)}.` };
  const h = hits(HIGH);
  if (h.length) return { priority: "high", reason: `Mentions ${quoteList(h)}.` };
  const cat = classify(text);
  if (cat === "feature-request" || cat === "how-to")
    return { priority: "low", reason: cat === "feature-request" ? "A feature request, nothing is broken." : "A how-to question, nothing is broken." };
  return { priority: "normal", reason: "No sign of urgency or breakage." };
}

const quoteList = (ws: string[]) => ws.slice(0, 3).map((w) => `“${w}”`).join(" and ");

const firstSentence = (s: string, max = 160) => {
  const flat = s.replace(/\s+/g, " ").trim();
  const m = flat.match(/^.+?[.!?](\s|$)/);
  const one = (m ? m[0] : flat).trim();
  return one.length <= max ? one : `${one.slice(0, max).replace(/\s+\S*$/, "")}…`;
};

type Msg = { kind: string; author_name: string; body: string };

/** Two short lines: what the customer asked, and where the conversation stands now. */
export function builtInSummary(subject: string, messages: Msg[]) {
  const talk = messages.filter((m) => m.kind === "customer" || m.kind === "reply" || m.kind === "note");
  const firstCustomer = talk.find((m) => m.kind === "customer");
  const last = talk[talk.length - 1];
  const asked = firstCustomer ? firstSentence(firstCustomer.body) : subject;
  if (!last || last === firstCustomer) return `${asked} No reply yet.`;
  const who = last.kind === "customer" ? "Customer" : last.kind === "note" ? `Team note (${last.author_name})` : `${last.author_name} replied`;
  return `${asked} Latest — ${who}: ${firstSentence(last.body, 140)}`;
}

export type TicketLite = { number: number; subject: string; status: string; first_body: string; created_at?: Date };

/** Other tickets about the same thing (same word matching as the knowledge base). */
export function similarTickets<T extends TicketLite>(t: { number: number; subject: string; first_body: string }, all: T[], limit = 3) {
  const others = all.filter((x) => x.number !== t.number).map((x) => ({ ...x, title: x.subject, body: x.first_body }));
  return rankArticles(`${t.subject} ${t.subject} ${t.first_body}`, others, limit)
    .filter((r) => r.score >= 6 && r.words.length >= 2)
    .map((r) => r.article);
}

/**
 * Repeated questions: groups of 2+ tickets that match each other strongly.
 * `covered` says whether a published help article already answers the group.
 */
export function repeatedQuestions<T extends TicketLite>(tickets: T[], articles: { title: string; body: string; category?: string; slug: string }[]) {
  const parent = tickets.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < tickets.length; i++) {
    for (const s of similarTickets(tickets[i]!, tickets, 5)) {
      const j = tickets.findIndex((x) => x.number === s.number);
      if (j >= 0) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, T[]>();
  tickets.forEach((t, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), t]));
  return [...groups.values()]
    .filter((g) => g.length >= 2)
    .map((g) => {
      const words = commonWords(g);
      const best = rankArticles(g.map((x) => `${x.subject} ${x.first_body}`).join(" "), articles, 1)[0];
      return { tickets: g, words, article: best && best.score >= 6 ? best.article : null };
    })
    .sort((a, b) => b.tickets.length - a.tickets.length);
}

function commonWords(g: TicketLite[]) {
  const count = new Map<string, number>();
  for (const t of g) for (const w of stems(t.subject)) count.set(w, (count.get(w) ?? 0) + 1);
  return [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, 4);
}
