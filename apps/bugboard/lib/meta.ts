/**
 * Severity, labels, releases and regressions. Pure functions, unit tested.
 *
 * Severity = how bad the impact is (set by whoever reproduces it).
 * Priority = how soon the team will fix it (a planning choice). They often differ:
 * a typo on the home page is trivial but may be fixed first; a crash in a rarely used admin screen is a blocker but can wait a day.
 */

export const SEVERITIES = ["blocker", "major", "minor", "trivial"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const SEVERITY_LABEL: Record<Severity, string> = { blocker: "Blocker", major: "Major", minor: "Minor", trivial: "Trivial" };
export const SEVERITY_HELP: Record<Severity, string> = {
  blocker: "People cannot do something important at all, or data is lost",
  major: "An important feature is broken, but there is a way around it",
  minor: "Something small is wrong; most people will not be held up",
  trivial: "Looks or wording only",
};
export const isSeverity = (v: unknown): v is Severity => SEVERITIES.includes(v as Severity);

// ---------- Labels ----------

export const MAX_LABELS = 8;

/** "Checkout, Mobile layout ,checkout" → ["checkout", "mobile-layout"]. Letters, digits and dashes; up to 24 characters each. */
export function parseLabels(input: string): string[] | { error: string } {
  const out: string[] = [];
  for (const raw of input.split(/[,\n]/)) {
    const l = raw.trim().toLowerCase().replace(/\s+/g, "-").replace(/-+/g, "-");
    if (!l) continue;
    if (!/^[a-z0-9][a-z0-9-]{0,23}$/.test(l)) return { error: `“${raw.trim()}” is not a valid label. Use letters, digits and dashes (up to 24).` };
    if (!out.includes(l)) out.push(l);
  }
  if (out.length > MAX_LABELS) return { error: `Up to ${MAX_LABELS} labels per bug.` };
  return out;
}

/** A stable colour per label, so "checkout" always looks the same. */
export function labelHue(label: string) {
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

// ---------- Releases ----------

/** Release names like "2.4.0", "v3.2", "2026.11". */
export function validVersion(v: string) {
  return /^v?\d+(\.\d+){0,3}([-+][0-9A-Za-z.-]{1,20})?$/.test(v.trim());
}

/** Compares versions number by number: 2.10.0 is after 2.9.3. A pre-release (2.5.0-beta) comes before 2.5.0. */
export function compareVersions(a: string, b: string) {
  const parse = (v: string) => {
    const [core, pre] = v.trim().replace(/^v/, "").split(/-(.*)/s, 2) as [string, string | undefined];
    return { nums: core.split("+")[0]!.split(".").map(Number), pre: pre ?? null };
  };
  const x = parse(a), y = parse(b);
  for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d;
  }
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre < y.pre ? -1 : 1;
}

export type Release = { id: string; project_id: string; version: string; released_on: string | null };

/** The release a fix will ship in: the lowest version not released yet (or released after today). */
export function upcomingRelease(releases: Release[], projectId: string, today: string) {
  return releases
    .filter((r) => r.project_id === projectId && (!r.released_on || r.released_on > today))
    .sort((a, b) => compareVersions(a.version, b.version))[0] ?? null;
}

/**
 * A regression is something that worked (a fix was checked and shipped) and broke again.
 * Reopening a bug that was verified as fixed in a shipped release counts; reopening an unverified fix,
 * or one whose release has not shipped yet, does not (that fix simply did not work yet).
 */
export function isRegressionOnReopen(b: { status: string; resolution: string | null; fixed_in: string | null }, fixShipped: boolean) {
  // The fix must have reached people: a fix in a release that has not shipped yet never "worked" for anyone.
  return b.status === "closed" && b.resolution === "fixed" && !!b.fixed_in && fixShipped;
}

/** Notes for one release, from its bugs. */
export function releaseNotes(bugs: { ref: string; title: string; severity: Severity; fixed_in: string | null; found_in: string | null; regression: boolean; status: string; resolution: string | null }[], releaseId: string) {
  const bySev = (a: { severity: Severity }, b: { severity: Severity }) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity);
  const fixed = bugs.filter((b) => b.fixed_in === releaseId).sort(bySev);
  const found = bugs.filter((b) => b.found_in === releaseId).sort(bySev);
  return {
    fixed,
    verified: fixed.filter((b) => b.status === "closed" && b.resolution === "fixed").length,
    found,
    stillOpen: found.filter((b) => b.status !== "closed").length,
    regressions: found.filter((b) => b.regression).length + fixed.filter((b) => b.regression && b.found_in !== releaseId).length,
  };
}
