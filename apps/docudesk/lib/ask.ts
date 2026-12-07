import "server-only";
import { claudeText } from "@p10/core/ai.ts";
import { sql } from "@p10/core/db.ts";
import { citesSources } from "./insight-rules.ts";
import { seesRestricted } from "./docs.ts";
import { unwrapLines } from "./unwrap.ts";

export type Source = { n: number; documentId: string; title: string; page: number; body: string; quote?: string; score: number };
export type Answer = { mode: "ai" | "passages"; text: string; sources: Source[]; note?: string; unverified?: boolean };

const STOP = new Set(
  "a an the and or but if of to in on at for from by with about as is are was were be been being do does did " +
    "what which who whom whose when where why how can could should would will shall may might must i you we they " +
    "it this that these those my our your their me us them there here any some much many please tell give".split(" "),
);

/** Turns a question into an OR query of its meaningful words, so partial matches still rank. */
export function questionTerms(q: string): string[] {
  const words = q.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return [...new Set(words.filter((w) => w.length > 1 && !STOP.has(w)))].slice(0, 12);
}

export async function findPassages(ws: string, question: string, limit = 5): Promise<Source[]> {
  const terms = questionTerms(question);
  if (!terms.length) return [];
  const rows = await sql()`
    with q as (select to_tsquery('english', ${terms.join(" | ")}) as tq)
    select c.document_id, d.title, c.page, c.body, ts_rank_cd(c.tsv, q.tq) as score
    from dd_chunks c cross join q
    join dd_documents d on d.id = c.document_id
    where c.workspace_id = ${ws} and c.tsv @@ q.tq and d.trashed_at is null
      and (${await seesRestricted()} or d.folder_id is null or not exists (select 1 from dd_folders rf where rf.id = d.folder_id and rf.restricted))
    order by score desc
    limit ${limit}`;
  return rows.map((r, i) => ({
    n: i + 1,
    documentId: r.document_id as string,
    title: r.title as string,
    page: r.page as number,
    body: r.body as string,
    score: Number(r.score),
  }));
}

/** The sentence inside a passage that shares the most words with the question. */
export function bestSentence(body: string, question: string): string {
  const terms = new Set(questionTerms(question).map((t) => t.slice(0, 5)));
  // Lines are boundaries too, so a heading is never glued to the sentence below it
  // (lines a PDF wrapped mid-sentence are joined first).
  const sentences = unwrapLines(body).split(/\n+|(?<=[.!?])\s+/).map((x) => x.trim()).filter((x) => x.length > 3);
  let best = sentences[0] ?? body;
  let bestScore = -1;
  for (const s of sentences) {
    const words = s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
    const score = words.filter((w) => terms.has(w.slice(0, 5))).length;
    if (score > bestScore) {
      best = s;
      bestScore = score;
    }
  }
  return best.trim();
}

/**
 * Answers a question from the workspace's documents.
 * Without an AI key: shows the best-matching passages (free, instant, never makes things up).
 * With ANTHROPIC_API_KEY set: Claude writes a short answer that cites those passages.
 */
export async function answerQuestion(ws: string, question: string): Promise<Answer> {
  const q = question.trim().slice(0, 500);
  const sources = await findPassages(ws, q);
  if (!sources.length) {
    return { mode: "passages", text: "I could not find anything about that in your documents.", sources: [] };
  }
  for (const s of sources) s.quote = bestSentence(s.body, q);
  // Through the shared helper: spend limits, the `ai` kill switch and the owner's usage record apply here too.
  const ai = await askClaude(ws, q, sources);
  if (ai.value === null) {
    if (ai.reason === "off") return { mode: "passages", text: bestSentence(sources[0]!.body, q), sources };
    const note = ai.reason === "limit"
      ? "The AI limit is reached for now, so here is the best matching passage instead."
      : "The AI answer is not available right now, so here is the best matching passage instead.";
    return { mode: "passages", text: bestSentence(sources[0]!.body, q), sources, note };
  }
  // An answer that cites none of the passages cannot be checked against the documents: say so.
  const cited = citesSources(ai.value, sources.map((s) => s.n));
  return { mode: "ai", text: ai.value, sources, ...(cited ? {} : { unverified: true }) };
}

function askClaude(ws: string, question: string, sources: Source[]) {
  const context = sources
    .map((s) => `[${s.n}] ${s.title} (page ${s.page})\n${s.body}`)
    .join("\n\n");
  return claudeText({
    workspaceId: ws,
    feature: "ask_answer",
    maxTokens: 2000,
    system:
      "You answer questions about a company's documents. Use only the numbered passages provided. " +
      "Answer in 1-3 short sentences of plain text, and cite passages like [1] or [2]. " +
      "If the passages do not contain the answer, say that the documents do not cover it.",
    prompt: `Passages:\n\n${context}\n\nQuestion: ${question}`,
  });
}
