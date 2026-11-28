/**
 * Free, built-in reply draft (no AI key needed). Pure functions, unit tested.
 * Picks the saved reply that best fits the customer's last message, or writes a short holding reply.
 */

const STOP = new Set(
  ("a an the and or but if of to in on at for from by with is are was were be it this that my our your i we you " +
    "hi hello thanks thank please can could would will have has had do does did not no just get got me us").split(" "),
);
const words = (t: string) =>
  new Set((t.toLowerCase().replace(/[’']/g, "").match(/[a-z]+/g) ?? []).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|s)$/, "")));

const CLAIMS_DONE = /\b(processed|refunded|fixed|resolved|completed|has been (sent|done|changed|updated)|i(\'|’)ve (sent|done|changed|updated|cancelled))\b/i;

export function bestSavedReply(customerText: string, saved: { title: string; body: string }[]) {
  const mine = words(customerText);
  let best: { title: string; body: string; score: number } | null = null;
  for (const r of saved) {
    // A reply that says something was already done ("I've processed the refund", "This is fixed") is never
    // picked automatically: only a person knows whether it really happened.
    if (CLAIMS_DONE.test(`${r.title} ${r.body}`)) continue;
    const theirs = words(`${r.title} ${r.body}`);
    let common = 0;
    for (const w of mine) if (theirs.has(w)) common++;
    const titleHit = [...words(r.title)].some((w) => mine.has(w));
    // One shared everyday word ("page") is not enough: need two, or a word from the reply's title.
    if (common < 2 && !titleHit) continue;
    const score = (common + (titleHit ? 1 : 0)) / Math.max(3, Math.sqrt(mine.size * theirs.size));
    if (!best || score > best.score) best = { ...r, score };
  }
  return best && best.score >= 0.12 ? best : null;
}

export function builtInDraft(input: { customer: string; subject: string; lastCustomer: string; agent: string; saved: { title: string; body: string }[] }) {
  const first = input.customer.split(/\s+/)[0] || "there";
  const pick = bestSavedReply(`${input.subject} ${input.lastCustomer}`, input.saved);
  if (pick) return { text: pick.body.replaceAll("{{name}}", first), why: `Based on your saved reply “${pick.title}”.` };
  return {
    text:
      `Hi ${first},\n\nThanks for getting in touch about “${input.subject}”. I'm looking into this now and ` +
      `will get back to you with an update as soon as I can.\n\nBest,\n${input.agent}`,
    why: "No saved reply fits, so this is a short holding reply.",
  };
}
