/**
 * Form fields: the types, checking a form's design, checking answers, analytics and CSV.
 * Pure functions (no database) so the rules are unit tested.
 */

import { formatProblem, isPattern, LENGTH_LIMIT, type PatternKey } from "./g14-rules.ts";

export const FIELD_TYPES = ["short", "long", "email", "number", "choice", "multi", "rating", "date", "yesno", "file", "page"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const TYPE_INFO: Record<FieldType, { label: string; hint: string; hasOptions?: boolean }> = {
  short: { label: "Short text", hint: "One line" },
  long: { label: "Long text", hint: "Paragraph" },
  email: { label: "Email", hint: "Checked format" },
  number: { label: "Number", hint: "Min / max" },
  choice: { label: "Single choice", hint: "Pick one", hasOptions: true },
  multi: { label: "Checkboxes", hint: "Pick many", hasOptions: true },
  rating: { label: "Rating", hint: "1 to 5 stars" },
  date: { label: "Date", hint: "Calendar" },
  yesno: { label: "Yes / No", hint: "Two buttons" },
  file: { label: "File upload", hint: "PDF, image, Word" },
  page: { label: "New page", hint: "Split into steps" },
};

/** "Show this question (or page) only if <earlier question> <op> <value>". */
export const OPS = ["is", "is_not", "includes", "gte", "lte", "answered", "empty"] as const;
export type Op = (typeof OPS)[number];
export type Condition = { field: string; op: Op; value: string };
export const OP_LABEL: Record<Op, string> = {
  is: "is", is_not: "is not", includes: "includes", gte: "is at least", lte: "is at most", answered: "is answered", empty: "is not answered",
};
/** Which conditions make sense for each kind of question. */
export function opsFor(t: FieldType): Op[] {
  if (t === "multi") return ["includes", "answered", "empty"];
  if (t === "choice" || t === "yesno") return ["is", "is_not", "answered", "empty"];
  if (t === "number" || t === "rating") return ["gte", "lte", "answered", "empty"];
  if (t === "page") return [];
  return ["answered", "empty"];
}

export type Field = {
  id: string;
  type: FieldType;
  label: string;
  help: string;
  required: boolean;
  options: string[];
  min?: number | null;
  max?: number | null;
  showIf?: Condition | null;
  /** G14a: length and format rules for text answers (short/long; format for short only). */
  minLength?: number | null;
  maxLength?: number | null;
  pattern?: PatternKey | null;
};

export type Answers = Record<string, string | string[] | number>;

export const MAX_FIELDS = 30;
export const MAX_OPTIONS = 20;
export const isFieldType = (v: unknown): v is FieldType => FIELD_TYPES.includes(v as FieldType);

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/** Checks a form design sent by the builder. Returns clean fields or the first problem (with the field's position). */
export function checkDesign(raw: unknown): { fields: Field[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: "The form could not be read. Please reload and try again." };
  if (raw.length === 0) return { error: "Add at least one question." };
  if (raw.length > MAX_FIELDS) return { error: `A form can have up to ${MAX_FIELDS} questions.` };
  const ids = new Set<string>();
  const fields: Field[] = [];
  for (const [i, r] of raw.entries()) {
    const n = `Question ${i + 1}`;
    const f = (r ?? {}) as Record<string, unknown>;
    const id = text(f.id, 64);
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id)) return { error: `${n}: bad or repeated id.` };
    ids.add(id);
    if (!isFieldType(f.type)) return { error: `${n}: unknown question type.` };
    const label = text(f.label, 200);
    if (!label) return { error: `${n}: please write the question.` };
    const field: Field = { id, type: f.type, label, help: text(f.help, 300), required: f.type !== "page" && f.required === true, options: [] };
    if (TYPE_INFO[f.type].hasOptions) {
      const opts = Array.isArray(f.options) ? f.options.map((o) => text(o, 100)).filter(Boolean) : [];
      const unique = [...new Set(opts)];
      if (unique.length < 2) return { error: `${n} (“${label}”): add at least two options.` };
      if (unique.length > MAX_OPTIONS) return { error: `${n}: up to ${MAX_OPTIONS} options.` };
      if (unique.length !== opts.length) return { error: `${n} (“${label}”): two options have the same text.` };
      field.options = unique;
    }
    if (f.type === "short" || f.type === "long") {
      const lim = LENGTH_LIMIT[f.type];
      const lo = num(f.minLength), hi = num(f.maxLength);
      if ((lo !== null && (!Number.isInteger(lo) || lo < 0 || lo > lim)) || (hi !== null && (!Number.isInteger(hi) || hi < 1 || hi > lim))) {
        return { error: `${n} (“${label}”): lengths must be whole numbers up to ${lim}.` };
      }
      if (lo !== null && hi !== null && lo > hi) return { error: `${n} (“${label}”): the shortest length is longer than the longest.` };
      if (lo) field.minLength = lo;
      if (hi) field.maxLength = hi;
      if (f.pattern != null && f.pattern !== "") {
        if (f.type !== "short" || !isPattern(f.pattern)) return { error: `${n} (“${label}”): choose one of the answer formats.` };
        field.pattern = f.pattern;
      }
    }
    if (f.type === "number") {
      field.min = num(f.min);
      field.max = num(f.max);
      if (field.min !== null && field.max !== null && field.min > field.max) return { error: `${n}: the smallest number is bigger than the largest.` };
    }
    if (f.showIf != null) {
      const c = f.showIf as Record<string, unknown>;
      const src = fields.find((x) => x.id === c.field);
      const what = f.type === "page" ? `Page “${label}”` : `${n} (“${label}”)`;
      if (!src) return { error: `${what}: the rule must use a question that comes before it.` };
      if (src.type === "page") return { error: `${what}: the rule must use a question, not a page.` };
      if (!OPS.includes(c.op as Op) || !opsFor(src.type).includes(c.op as Op)) return { error: `${what}: that rule does not fit the question “${src.label}”.` };
      const op = c.op as Op;
      let value = text(c.value, 100);
      if (op === "answered" || op === "empty") value = "";
      else if (op === "gte" || op === "lte") {
        if (num(value) === null) return { error: `${what}: the rule needs a number.` };
      } else {
        const opts = src.type === "yesno" ? ["Yes", "No"] : src.options;
        if (!opts.includes(value)) return { error: `${what}: choose one of the options of “${src.label}”.` };
      }
      field.showIf = { field: src.id, op, value };
    }
    fields.push(field);
  }
  // Every page needs at least one question.
  for (const [i, f] of fields.entries()) {
    if (f.type === "page" && (i === fields.length - 1 || fields[i + 1]!.type === "page")) return { error: `Page “${f.label}” has no questions.` };
  }
  if (!fields.some((f) => f.type !== "page")) return { error: "Add at least one question." };
  return { fields };
}

// ---------- Adaptive form engine ----------

/** True when the rule holds for the answers given so far. A hidden or empty question counts as "not answered". */
export function conditionMet(c: Condition, answers: Answers) {
  const v = answers[c.field];
  const has = v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0);
  switch (c.op) {
    case "answered": return has;
    case "empty": return !has;
    case "is": return has && String(v) === c.value;
    case "is_not": return !has || String(v) !== c.value; // not answering is also "not X"
    case "includes": return Array.isArray(v) && v.includes(c.value);
    case "gte": return has && Number(v) >= Number(c.value);
    case "lte": return has && Number(v) <= Number(c.value);
  }
}

/**
 * Which questions and pages a person sees, given their answers. Works top to bottom: a page break's rule hides
 * every question until the next page; answers of hidden questions are ignored by later rules.
 */
export function visibleIds(fields: Field[], answers: Answers) {
  const seen: Answers = {};
  const visible = new Set<string>();
  let pageOn = true;
  for (const f of fields) {
    const ok = !f.showIf || conditionMet(f.showIf, seen);
    if (f.type === "page") {
      pageOn = ok;
      if (ok) visible.add(f.id);
      continue;
    }
    if (pageOn && ok) {
      visible.add(f.id);
      if (answers[f.id] !== undefined) seen[f.id] = answers[f.id]!;
    }
  }
  return visible;
}

/** The questions only (no page breaks), e.g. for tables, analytics and CSV. */
export const answerFields = (fields: Field[]) => fields.filter((f) => f.type !== "page");

/** Splits the form into steps at each page break. A form without page breaks is one step. */
export function pagesOf(fields: Field[]) {
  const pages: { id: string; title: string; help: string; showIf: Condition | null; fields: Field[] }[] = [];
  for (const f of fields) {
    if (f.type === "page") pages.push({ id: f.id, title: f.label, help: f.help, showIf: f.showIf ?? null, fields: [] });
    else {
      if (!pages.length) pages.push({ id: "_start", title: "", help: "", showIf: null, fields: [] });
      pages.at(-1)!.fields.push(f);
    }
  }
  return pages;
}

/** Reads typed values loosely (no errors), only to decide what to show while someone fills the form in. */
export function looseAnswers(fields: Field[], raw: Record<string, string[]>): Answers {
  const a: Answers = {};
  for (const f of fields) {
    const vals = (raw[f.id] ?? []).map((v) => v.trim()).filter(Boolean);
    if (!vals.length) continue;
    a[f.id] = f.type === "multi" ? vals : f.type === "number" || f.type === "rating" ? Number(vals[0]!.replace(",", ".")) : vals[0]!;
  }
  return a;
}

/** "Shown if “Are you coming?” is Yes" — for the builder. */
export function describeCondition(c: Condition, fields: Field[]) {
  const src = fields.find((f) => f.id === c.field);
  return `Shown if “${src?.label || "an earlier question"}” ${OP_LABEL[c.op]}${c.value ? ` ${c.value}` : ""}`;
}

/**
 * Checks what a person typed into the public form.
 * `raw` holds every value sent for each field id (checkboxes send several).
 */
export function checkAnswers(fields: Field[], raw: Record<string, string[]>): { answers: Answers } | { errors: Record<string, string> } {
  const answers: Answers = {};
  const errors: Record<string, string> = {};
  // Rules are checked against answers already accepted above, so hidden questions are never required and never saved.
  let pageOn = true;
  for (const f of fields) {
    const shown = !f.showIf || conditionMet(f.showIf, answers);
    if (f.type === "page") { pageOn = shown; continue; }
    if (!pageOn || !shown) continue;
    const values = (raw[f.id] ?? []).map((v) => v.replace(/\u0000/g, "").trim()).filter(Boolean);
    const one = values[0] ?? "";
    if (!values.length) {
      if (f.required) errors[f.id] = f.type === "multi" ? "Please pick at least one." : f.type === "choice" || f.type === "yesno" || f.type === "rating" ? "Please choose one." : "This question is required.";
      continue;
    }
    switch (f.type) {
      case "short":
        if (one.length > 300) errors[f.id] = "Please keep it under 300 characters.";
        else if (formatProblem(f, one)) errors[f.id] = formatProblem(f, one)!;
        else answers[f.id] = one;
        break;
      case "long":
        if (one.length > 5000) errors[f.id] = "Please keep it under 5,000 characters.";
        else if (formatProblem(f, one)) errors[f.id] = formatProblem(f, one)!;
        else answers[f.id] = one;
        break;
      case "email":
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(one) || one.length > 200) errors[f.id] = "Please enter a valid email, like name@example.com.";
        else answers[f.id] = one.toLowerCase();
        break;
      case "number": {
        const n = Number(one.replace(",", "."));
        if (!Number.isFinite(n) || !/^-?\d+([.,]\d+)?$/.test(one)) errors[f.id] = "Please enter a number.";
        else if (f.min != null && n < f.min) errors[f.id] = `Please enter ${f.min} or more.`;
        else if (f.max != null && n > f.max) errors[f.id] = `Please enter ${f.max} or less.`;
        else answers[f.id] = n;
        break;
      }
      case "choice":
        if (!f.options.includes(one)) errors[f.id] = "Please choose one of the options.";
        else answers[f.id] = one;
        break;
      case "multi": {
        const picked = [...new Set(values)];
        if (picked.some((v) => !f.options.includes(v))) errors[f.id] = "Please choose from the options.";
        else answers[f.id] = f.options.filter((o) => picked.includes(o)); // keep the form's order
        break;
      }
      case "rating": {
        const n = Number(one);
        if (!Number.isInteger(n) || n < 1 || n > 5) errors[f.id] = "Please choose 1 to 5 stars.";
        else answers[f.id] = n;
        break;
      }
      case "date": {
        const ok = /^\d{4}-\d{2}-\d{2}$/.test(one) && !Number.isNaN(Date.parse(`${one}T00:00:00Z`)) && new Date(`${one}T00:00:00Z`).toISOString().startsWith(one);
        if (!ok) errors[f.id] = "Please enter a real date.";
        else answers[f.id] = one;
        break;
      }
      case "yesno":
        if (one !== "Yes" && one !== "No") errors[f.id] = "Please choose Yes or No.";
        else answers[f.id] = one;
        break;
      case "file":
        // The file name for now; the server checks the bytes and saves the file (see forms.ts submit).
        answers[f.id] = one.slice(0, 200);
        break;
    }
  }
  return Object.keys(errors).length ? { errors } : { answers };
}

export type Summary =
  | { kind: "options"; answered: number; counts: { option: string; n: number }[] }
  | { kind: "rating"; answered: number; average: number; counts: number[] }
  | { kind: "number"; answered: number; average: number; min: number; max: number }
  | { kind: "text"; answered: number; latest: string[] };

/** One summary per question, for the analytics tab. */
export function summarize(fields: Field[], all: Answers[]): Record<string, Summary> {
  const out: Record<string, Summary> = {};
  for (const f of answerFields(fields)) {
    const vals = all.map((a) => a[f.id]).filter((v) => v !== undefined && v !== "");
    if (f.type === "choice" || f.type === "multi" || f.type === "yesno") {
      const opts = f.type === "yesno" ? ["Yes", "No"] : f.options;
      const counts = opts.map((option) => ({ option, n: vals.filter((v) => (Array.isArray(v) ? v.includes(option) : v === option)).length }));
      out[f.id] = { kind: "options", answered: vals.length, counts };
    } else if (f.type === "rating") {
      const ns = vals.map(Number).filter((n) => n >= 1 && n <= 5);
      const counts = [1, 2, 3, 4, 5].map((s) => ns.filter((n) => n === s).length);
      out[f.id] = { kind: "rating", answered: ns.length, average: ns.length ? round1(ns.reduce((a, b) => a + b, 0) / ns.length) : 0, counts };
    } else if (f.type === "number") {
      const ns = vals.map(Number).filter(Number.isFinite);
      out[f.id] = ns.length
        ? { kind: "number", answered: ns.length, average: round1(ns.reduce((a, b) => a + b, 0) / ns.length), min: Math.min(...ns), max: Math.max(...ns) }
        : { kind: "number", answered: 0, average: 0, min: 0, max: 0 };
    } else {
      out[f.id] = { kind: "text", answered: vals.length, latest: vals.slice(0, 4).map(String) };
    }
  }
  return out;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Plain-text value for tables and CSV. */
export function display(v: Answers[string] | undefined) {
  if (v === undefined) return "";
  return Array.isArray(v) ? v.join(", ") : String(v);
}

/**
 * CSV that opens safely in Excel: every value quoted, and values starting with = + - @ get a leading
 * apostrophe so a spreadsheet never runs them as formulas (CSV injection).
 */
export function toCsv(all: Field[], rows: { number: number; created_at: Date | string; answers: Answers }[]) {
  const fields = answerFields(all);
  const cell = (s: string) => {
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const head = ["#", "Submitted at (UTC)", ...fields.map((f) => f.label)];
  const lines = rows.map((r) => [
    String(r.number),
    new Date(r.created_at).toISOString().replace("T", " ").slice(0, 16),
    ...fields.map((f) => display(r.answers[f.id])),
  ]);
  return "﻿" + [head, ...lines].map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n";
}
