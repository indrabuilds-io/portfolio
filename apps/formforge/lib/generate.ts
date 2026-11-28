/**
 * Built-in helpers that work without any AI key:
 *  - make a form from a short description ("A volunteer sign-up asking for name, email, which days (Sat, Sun) and T-shirt size")
 *  - suggest better wording for one question.
 * Pure and unit tested. Claude (when a key is set) is tried first by the server; its result goes through the same checks.
 */
import { checkDesign, type Field, type FieldType } from "./fields.ts";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const QUESTION_START = /^(do|does|did|are|is|was|were|will|would|can|could|have|has|should|how|what|which|who|when|where|why)\b/i;

/** Splits "a, b (x, y) and c" on commas / "and", but not inside brackets. */
export function splitItems(s: string) {
  const out: string[] = [];
  let depth = 0, cur = "";
  const flush = () => { const t = cur.trim().replace(/^(and|or|plus|also)\s+/i, "").replace(/[.;:]$/, "").trim(); if (t) out.push(t); cur = ""; };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === "," || ch === ";")) { flush(); continue; }
    if (depth === 0 && /^\s+and\s+/i.test(s.slice(i, i + 6)) && !/\b(yes|no)$/i.test(cur.trim())) { flush(); i += s.slice(i).match(/^\s+and\s+/i)![0].length - 1; continue; }
    cur += ch;
  }
  flush();
  return out;
}

/** One described item → one question. */
export function itemToField(item: string, id: string): Field {
  const m = item.match(/^(.*?)\s*\(([^)]*)\)\s*(.*)$/);
  const text = (m ? `${m[1]} ${m[3]}` : item).replace(/\s+/g, " ").trim();
  const options = m ? [...new Set(m[2]!.split(/,|\/|\bor\b/i).map((o) => cap(o.trim())).filter(Boolean))] : [];
  const t = text.toLowerCase();
  const f = (type: FieldType, label: string, extra: Partial<Field> = {}): Field => ({ id, type, label: label.slice(0, 200), help: "", required: false, options: [], ...extra });
  let label = cap(text.replace(/^(their|your|the|a|an)\s+/i, ""));
  // Questions speak to the person filling in the form: "do they have a car" → "Do you have a car?".
  label = label.replace(/\b(they|he|she)\b/gi, "you").replace(/\b(their|his|her)\b/gi, "your")
    .replace(/^(Which|What) (.+?) you (can|could|will|would|do) (.+)$/i, "$1 $2 $3 you $4");
  if (QUESTION_START.test(label) && !/\?$/.test(label)) label += "?";

  if (/\be-?mail\b/.test(t)) return f("email", /work/.test(t) ? "Work email" : "Email", { required: true });
  if (/\b(phone|mobile|telephone)\b/.test(t)) return f("short", "Phone number");
  if (/\b(cv|resume|résumé|upload|attach(ment)?|photo|file|document)\b/.test(t)) return f("file", label);
  if (options.length >= 2) {
    const multi = /\b(which|any|all|select|pick|interests|topics|days|skills|languages)\b/.test(t) && !/\bwhich (one|session|option)\b/.test(t);
    return f(multi ? "multi" : "choice", label, { options: options.slice(0, 20) });
  }
  if (/\bsize\b/.test(t)) return f("choice", label, { options: ["XS", "S", "M", "L", "XL", "XXL"] });
  if (/^(full )?name$|^(first|last|your|full) name|\bname\b/.test(t) && !/\b(company|team|business|project|event)\b/.test(t)) return f("short", /full|^name$/.test(t) ? "Full name" : label, { required: /^(full )?name$/.test(t) });
  if (/\b(rating|rate|how happy|satisf|stars?|scale)\b/.test(t)) return f("rating", label);
  if (/\b(date|birthday|when)\b/.test(t)) return f("date", label);
  if (/\b(how many|number of|age|quantity|budget|count|years of)\b/.test(t)) return f("number", label);
  if (/^(do|does|did|are|is|will|would|can|have|has)\b/.test(t) || /\b(yes\/no|yes or no)\b/.test(t)) return f("yesno", label);
  if (/\b(comments?|message|feedback|notes?|anything else|questions?|describe|why|tell us|ideas?|suggestions?|about you)\b/.test(t)) return f("long", label);
  return f("short", label);
}

const KIND: [RegExp, Field[]][] = [
  [/\b(feedback|survey|satisfaction|review|nps)\b/i, [
    itemToField("how happy are you overall (rating)", "q1"), itemToField("what did you like most", "q2"), itemToField("what could we do better (feedback)", "q3"), itemToField("email", "q4"),
  ]],
  [/\b(apply|application|job|hiring|candidate|vacanc)/i, [
    itemToField("full name", "q1"), itemToField("email", "q2"), itemToField("your CV (upload)", "q3"), itemToField("why do you want this role (tell us)", "q4"),
  ]],
  [/\b(sign[- ]?up|register|registration|rsvp|event|webinar|workshop|meetup|attend)/i, [
    itemToField("full name", "q1"), itemToField("email", "q2"), itemToField("will you attend in person", "q3"), itemToField("any questions for us", "q4"),
  ]],
  [/\b(book|booking|appointment|reservation|order)/i, [
    itemToField("full name", "q1"), itemToField("email", "q2"), itemToField("preferred date", "q3"), itemToField("anything else we should know", "q4"),
  ]],
];

/** Makes a form design from a description. Always returns a design that passes checkDesign. */
export function generateForm(description: string): { title: string; description: string; fields: Field[] } | { error: string } {
  const text = description.replace(/\s+/g, " ").trim().slice(0, 1000);
  if (text.length < 8) return { error: "Describe the form in a sentence, e.g. “A volunteer sign-up asking for name, email and which days (Sat, Sun)”." };
  const split = text.match(/^(.*?)\b(?:that asks? (?:for|about)?|asking (?:for|about)?|which asks? (?:for|about)?|to collect|collecting|with questions? (?:about|for)?|with fields? for|with)\b\s*(.*)$/i);
  let head = (split ? split[1]! : text).replace(/^(i (need|want)|we (need|want)|make|create|build|please)\s+/i, "").replace(/^(a|an|the)\s+/i, "").replace(/\bform\b/i, "").replace(/[.,:;\s]+$/, "").trim();
  if (head.length > 60) head = head.slice(0, 60).replace(/\s+\S*$/, "");
  const title = cap(head) || "New form";
  let fields = split ? splitItems(split[2]!).slice(0, 30).map((item, i) => itemToField(item, `q${i + 1}`)) : [];
  if (!fields.length) fields = (KIND.find(([re]) => re.test(text))?.[1] ?? [itemToField("full name", "q1"), itemToField("email", "q2"), itemToField("message", "q3")]).map((f) => ({ ...f, options: [...f.options] }));
  // Two items can turn into the same question (e.g. "email" twice); keep the first.
  const seen = new Set<string>();
  fields = fields.filter((f) => !seen.has(f.label.toLowerCase()) && seen.add(f.label.toLowerCase()));
  const checked = checkDesign(fields);
  if ("error" in checked) return { error: "Could not turn that into a form. Try listing the questions after “asking for”." };
  return { title: /form|survey|sign-up|sign up|application/i.test(title) ? title : `${title} form`, description: "", fields: checked.fields };
}

// ---------- Better wording ----------

export type Improvement = { label: string; reasons: string[] };

/** Suggests clearer wording for one question, with the reasons. null when the question already reads well. */
export function improveQuestion(f: Pick<Field, "label" | "type">): Improvement | null {
  let label = f.label.trim().replace(/\s+/g, " ");
  if (!label) return null;
  const reasons: string[] = [];
  const letters = label.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 6 && letters === letters.toUpperCase()) {
    label = cap(label.toLowerCase());
    reasons.push("Capital letters read as shouting.");
  }
  const filler = /^(please tell us |please |kindly |could you (please )?(tell us|let us know) |can you (please )?(tell us|let us know) |we would (like|love) to know |i would like to know )/i;
  if (filler.test(label)) {
    const rest = label.replace(filler, "");
    // "…tell us how you heard about us" cannot simply be cut: it needs rewording as a direct question.
    if (/^(how|what|where|why|when|which|who|if|whether)\b/i.test(rest)) reasons.push("Ask it directly as a question (for example “How did …?”) instead of “please tell us …”.");
    else {
      label = cap(rest);
      reasons.push("Shorter and more direct.");
    }
  }
  const leading: [RegExp, string][] = [
    [/^don'?t you (agree|think) (that )?/i, "Do you agree that "],
    [/^wouldn'?t you say (that )?/i, "Would you say that "],
    [/^how (great|amazing|good|wonderful|much did you (love|enjoy)) (was|were|is|are)?\s*/i, "How was "],
    [/^how much did you (love|enjoy) /i, "How did you find "],
  ];
  for (const [re, to] of leading) {
    if (re.test(label)) {
      label = label.replace(re, to).replace(/\s+/g, " ");
      reasons.push("The old wording hints at the answer you want. Neutral questions get honest answers.");
      break;
    }
  }
  if ((f.type === "yesno" || f.type === "rating") && /\b\w+ (and|or) \w+\?$/.test(label) && !/\b(yes|no)\b/i.test(label)) {
    label = label.replace(/ (and|or) \w+\?$/, "?");
    reasons.push("It asked two things at once. Ask the other part as its own question.");
  }
  if (QUESTION_START.test(label) && !/[?]$/.test(label) && !filler.test(label)) {
    label = `${label.replace(/[.!:]$/, "")}?`;
    reasons.push("Add a question mark.");
  }
  if (label.length > 100) reasons.push("Long questions get skipped. Try to stay under 100 characters.");
  return reasons.length ? { label, reasons } : null;
}
