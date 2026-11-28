/**
 * Knowledge-base matching: free, built-in, no AI key needed. Pure functions, unit tested.
 * Finds the help articles that fit a customer's question (ticket page + public form).
 */

const STOP = new Set(
  ("a an the and or but if of to in on at for from by with is are was were be it its this that these those my our your " +
    "i we you he she they them me us hi hello thanks thank please can could would will should have has had do does did not " +
    "no just get got how what when where why which who there here any some all also about into out up so too very " +
    "say says said page after before again still yet since until while then than now today yesterday keep keeps one two").split(" "),
);

/** Lower-case word stems without filler words ("Resetting passwords" → reset, password). */
export function stems(text: string) {
  const out = new Set<string>();
  for (const w of text.toLowerCase().replace(/[’']/g, "").match(/[a-z0-9]+/g) ?? []) {
    if (w.length < 3 || STOP.has(w)) continue;
    out.add(w.replace(/(ing|ed|es|s)$/, "") || w);
  }
  return out;
}

export type Matchable = { title: string; body: string; category?: string };

/**
 * Score each article against the question: a word in the title counts 3, in the category 2, in the body 1.
 * An article needs a title hit or at least two different matching words, so one common word is not enough.
 */
export function rankArticles<T extends Matchable>(question: string, articles: T[], limit = 3) {
  const q = stems(question);
  if (q.size === 0) return [];
  const scored: { article: T; score: number; words: string[] }[] = [];
  for (const a of articles) {
    const title = stems(a.title);
    const cat = stems(a.category ?? "");
    const body = stems(a.body);
    let score = 0;
    let titleHit = false;
    const hit: string[] = [];
    for (const w of q) {
      const s = title.has(w) ? 3 : cat.has(w) ? 2 : body.has(w) ? 1 : 0;
      if (s === 3) titleHit = true;
      if (s) { score += s; hit.push(w); }
    }
    if (titleHit || hit.length >= 2) scored.push({ article: a, score, words: hit });
  }
  return scored.sort((x, y) => y.score - x.score || x.article.title.localeCompare(y.article.title)).slice(0, limit);
}

/** URL-safe slug from a title: "How do I reset my password?" → "how-do-i-reset-my-password". */
export function slugify(title: string) {
  const s = title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s.slice(0, 70).replace(/-+$/, "") || "article";
}

/** Short plain preview of an article body. */
export function excerpt(body: string, max = 160) {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max).replace(/\s+\S*$/, "")}…`;
}
