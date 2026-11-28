/**
 * GLOBAL JOB MATCH + PORTFOLIO PROOF. For one job: every skill it asks for, whether it is required or
 * nice-to-have, your level, and the live projects that prove it. Free, pure, unit tested, fully explained.
 * Only the person's own skills and projects are used; nothing is invented.
 */
import { SKILLS } from "./job-parse.ts";

export type Level = "strong" | "working" | "learning";
export type MatchInput = {
  job: { skills: string[]; description: string; min_years: number | null };
  years: number | null;
  skills: { name: string; level: Level; evidence: string }[];
  projects: { id: string; name: string; tech: string[]; live_url: string; github_url: string }[];
};

export type SkillRow = {
  skill: string; need: "required" | "nice"; level: Level | null; evidence: string;
  proof: { id: string; name: string; live_url: string; github_url: string }[]; points: number; max: number;
};

export type Match = {
  score: number; verdict: "strong" | "partial" | "weak"; rows: SkillRow[];
  missing: SkillRow[]; required: { total: number; have: number }; proven: number;
  experience: { asks: number | null; have: number | null; short: number }; lines: string[];
};

const LEVEL_VALUE: Record<Level, number> = { strong: 1, working: 0.8, learning: 0.3 };
const NICE = /\b(nice[- ]to[- ]have|bonus|a plus|is a plus|preferred|ideally|good to have|not required|optional)\b/i;

/** Skills that only appear in "nice to have / bonus / a plus" sentences. A skill also named elsewhere stays required. */
export function niceToHave(description: string, skills: string[]) {
  const sentences = description.split(/\n+|(?<=[.!?])\s+/);
  const patterns = new Map(SKILLS.map(([n, re]) => [n, re]));
  const nice = new Set<string>();
  for (const name of skills) {
    const re = patterns.get(name);
    if (!re) continue;
    const where = sentences.filter((s) => re.test(s));
    if (where.length && where.every((s) => NICE.test(s))) nice.add(name);
  }
  return nice;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]/g, "");

/**
 * Score out of 100. Each required skill is worth 2 points, each nice-to-have 1. You earn a share by level:
 * strong 100%, working 80%, learning 30%, missing 0. A skill with no project proof earns 80% of that.
 * Then 10 points off per year below the experience asked for (at most 30).
 */
export function matchJob({ job, years, skills, projects }: MatchInput): Match {
  const nice = niceToHave(job.description, job.skills);
  const mine = new Map(skills.map((s) => [norm(s.name), s]));
  const rows: SkillRow[] = job.skills.map((skill) => {
    const s = mine.get(norm(skill));
    const proof = projects.filter((p) => p.tech.some((t) => norm(t) === norm(skill)))
      .map(({ id, name, live_url, github_url }) => ({ id, name, live_url, github_url }));
    const need = nice.has(skill) ? "nice" : "required";
    const max = need === "required" ? 2 : 1;
    const points = s ? max * LEVEL_VALUE[s.level] * (proof.length ? 1 : 0.8) : 0;
    return { skill, need, level: s?.level ?? null, evidence: s?.evidence ?? "", proof, points, max };
  });
  rows.sort((a, b) => (a.need === b.need ? (b.points / b.max) - (a.points / a.max) : a.need === "required" ? -1 : 1));
  const total = rows.reduce((a, r) => a + r.max, 0);
  let score = total ? (rows.reduce((a, r) => a + r.points, 0) / total) * 100 : 0;
  const short = job.min_years !== null && years !== null && years < job.min_years ? job.min_years - years : 0;
  score = Math.max(0, Math.round(score - Math.min(30, short * 10)));
  const req = rows.filter((r) => r.need === "required");
  const have = req.filter((r) => r.level).length;
  const proven = rows.filter((r) => r.level && r.proof.length).length;
  const missing = rows.filter((r) => !r.level);

  const lines: string[] = [];
  if (!rows.length) lines.push("The posting names no skills we recognise, so there is nothing to compare yet.");
  else {
    lines.push(`You have ${have} of ${req.length} required skill${req.length === 1 ? "" : "s"}${rows.length > req.length ? ` and ${rows.filter((r) => r.need === "nice" && r.level).length} of ${rows.length - req.length} nice-to-have` : ""}.`);
    const matched = rows.filter((r) => r.level).length;
    if (matched) lines.push(proven ? `${proven} of your ${matched} matching skill${matched === 1 ? " is" : "s are"} backed by a live project.` : "None of your matching skills is backed by a project yet.");
    const weak = rows.filter((r) => r.level === "learning");
    if (weak.length) lines.push(`Still learning: ${weak.map((r) => r.skill).join(", ")}.`);
  }
  if (job.min_years !== null) {
    lines.push(years === null ? `Asks for ${job.min_years}+ years; add your years to your profile to compare.`
      : short ? `Asks for ${job.min_years}+ years; you have ${years} (−${Math.min(30, Math.round(short * 10))} points).`
        : `Asks for ${job.min_years}+ years; you have ${years}.`);
  }
  return {
    score, verdict: score >= 75 ? "strong" : score >= 50 ? "partial" : "weak", rows, missing,
    required: { total: req.length, have }, proven, experience: { asks: job.min_years, have: years, short }, lines,
  };
}
