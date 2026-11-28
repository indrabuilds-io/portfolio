/**
 * Free, built-in summary of written answers (no AI key needed). Pure functions, unit tested.
 * Finds the words and two-word phrases people repeat most, with how many answers mention each.
 */

export type Theme = { theme: string; count: number; example: string };
export type ThemeSummary = { summary: string; themes: Theme[] };

const STOP = new Set(
  ("a an the and or but if of to in on at for from by with about as is are was were be been it its this that " +
    "these those i me my we our you your they them their he she his her there here so too very really just also " +
    "would could should will can cant dont didnt not no yes more most some any all much many one get got have had has " +
    "do does did make made like keep going thing things bit lot please thanks thank honestly nothing great good " +
    "out every day often time now still when").split(" "),
);

const keep = (w: string) => w.length > 2 && !STOP.has(w);

/** Words worth counting, plus two-word phrases that really stand next to each other ("dark mode"). */
function keys(text: string) {
  const all = text.toLowerCase().replace(/[’']/g, "").match(/[a-z0-9]+/g) ?? [];
  const out = new Set(all.filter(keep));
  all.forEach((w, i) => {
    const next = all[i + 1];
    if (next && keep(w) && keep(next)) out.add(`${w} ${next}`);
  });
  return out;
}

export function findThemes(answers: string[], max = 5): ThemeSummary {
  const clean = answers.map((a) => a.trim()).filter(Boolean);
  if (!clean.length) return { summary: "No written answers yet.", themes: [] };
  const counts = new Map<string, Set<number>>();
  clean.forEach((a, i) => {
    for (const k of keys(a)) {
      if (!counts.has(k)) counts.set(k, new Set());
      counts.get(k)!.add(i);
    }
  });
  const ranked = [...counts.entries()]
    .map(([theme, ids]) => ({ theme, ids, score: ids.size * (theme.includes(" ") ? 2.2 : 1) }))
    .filter((t) => t.ids.size >= 2)
    .sort((a, b) => b.score - a.score || a.theme.localeCompare(b.theme));
  const themes: (Theme & { ids: Set<number>; parts: string[]; phrase: boolean })[] = [];
  for (const t of ranked) {
    const parts = t.theme.split(" ");
    // Skip a word already inside a chosen phrase ("dark" after "dark mode").
    if (themes.some((x) => parts.every((p) => x.parts.includes(p)))) continue;
    // Words that appear in (almost) the same answers are one theme: "checkout, phone, slow".
    const same = themes.find((x) => overlap(x.ids, t.ids) >= 0.8);
    if (same) {
      // Grow single words only ("checkout" → "checkout, phone, slow"); a phrase like "dark mode" stays as it is.
      if (same.parts.length < 3 && !same.phrase) {
        same.parts.push(...parts.filter((p) => !same.parts.includes(p)));
        same.theme = same.parts.slice(0, 3).join(", ");
      }
      continue;
    }
    themes.push({ theme: t.theme, count: t.ids.size, example: clean[[...t.ids][0]!]!.slice(0, 200), ids: t.ids, parts, phrase: parts.length > 1 });
    if (themes.length >= max) break;
  }
  const n = clean.length;
  const out = themes.map(({ theme, count, example }) => ({ theme, count, example })).sort((a, b) => b.count - a.count); // stable: ties keep their order
  const summary = out.length
    ? `${n} written answer${n === 1 ? "" : "s"}. Most mentioned: ${out.slice(0, 3).map((t) => `“${t.theme}” (${t.count})`).join("; ")}.`
    : `${n} written answer${n === 1 ? "" : "s"}, with no topic repeated yet.`;
  return { summary, themes: out };
}

/** How alike two sets of answers are: 1 = exactly the same answers. */
function overlap(a: Set<number>, b: Set<number>) {
  let n = 0;
  for (const x of b) if (a.has(x)) n++;
  return n / Math.max(a.size, b.size);
}
