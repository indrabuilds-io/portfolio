/**
 * G14a rules (pure, unit tested): answer formats (fixed presets — no typed-in regex, so no pattern can hang the server),
 * moving questions, and copying a saved group of questions into a form.
 */
import type { Field } from "./fields.ts";

export const PATTERNS = {
  digits: { label: "Digits only", test: (v: string) => /^\d+$/.test(v), message: "Please use digits only." },
  letters: { label: "Letters only", test: (v: string) => /^[\p{L}][\p{L} '’-]*$/u.test(v), message: "Please use letters only." },
  alnum: { label: "Letters and digits", test: (v: string) => /^[\p{L}\p{N}]+$/u.test(v), message: "Please use only letters and digits (no spaces)." },
  phone: { label: "Phone number", test: (v: string) => /^\+?[\d\s().-]{7,22}$/.test(v) && (v.match(/\d/g)?.length ?? 0) >= 7, message: "Please enter a phone number, like +44 20 7946 0958." },
  url: {
    label: "Web address",
    test: (v: string) => { try { const u = new URL(v); return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes("."); } catch { return false; } },
    message: "Please enter a full web address, like https://example.com.",
  },
  zip_us: { label: "US ZIP code", test: (v: string) => /^\d{5}(-\d{4})?$/.test(v), message: "Please enter a ZIP code, like 94103." },
  postcode_uk: { label: "UK postcode", test: (v: string) => /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i.test(v), message: "Please enter a UK postcode, like SW1A 1AA." },
} as const;
export type PatternKey = keyof typeof PATTERNS;
export const isPattern = (v: unknown): v is PatternKey => typeof v === "string" && Object.hasOwn(PATTERNS, v);

/** The hard limits per text type (the answer check already enforces these). */
export const LENGTH_LIMIT = { short: 300, long: 5000 } as const;

/** Checks one typed answer against the question's own length and format rules. Returns a message, or null when fine. */
export function formatProblem(f: Pick<Field, "minLength" | "maxLength" | "pattern">, v: string) {
  const n = [...v].length;
  if (f.minLength != null && n < f.minLength) return `Please write at least ${f.minLength} characters (now ${n}).`;
  if (f.maxLength != null && n > f.maxLength) return `Please keep it to ${f.maxLength} characters (now ${n}).`;
  if (f.pattern && !PATTERNS[f.pattern].test(v)) return PATTERNS[f.pattern].message;
  return null;
}

/** Moves one item to another position (drag and drop). Out-of-range positions change nothing. */
export function reorder<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it!);
  return next;
}

/**
 * A saved group as new questions for a form: every question gets a new id; rules that point inside the group
 * follow the new ids; rules that point outside the group are dropped (that question is not in the new form).
 */
export function instantiateGroup(group: Field[], newId: () => string): { fields: Field[]; droppedRules: number } {
  const map = new Map(group.map((f) => [f.id, newId()]));
  let droppedRules = 0;
  const fields = group.map((f) => {
    let showIf = f.showIf ?? null;
    if (showIf) {
      const to = map.get(showIf.field);
      if (to) showIf = { ...showIf, field: to };
      else { showIf = null; droppedRules++; }
    }
    return { ...f, id: map.get(f.id)!, showIf };
  });
  return { fields, droppedRules };
}

export const ACCESS = ["public", "password", "members"] as const;
export type Access = (typeof ACCESS)[number];
export const ACCESS_LABEL: Record<Access, string> = {
  public: "Anyone with the link",
  password: "People with the link and the password",
  members: "Only signed-in members of this workspace",
};
export const isAccess = (v: unknown): v is Access => ACCESS.includes(v as Access);
