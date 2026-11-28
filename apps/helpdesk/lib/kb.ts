import "server-only";
import { sql } from "@p10/core/db.ts";
import { rankArticles, slugify } from "./kb-match.ts";

/** Knowledge base: articles written by the team; published ones appear in the public help centre. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (s: string, max: number) => s.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim().slice(0, max);

export type Article = {
  id: string; slug: string; title: string; category: string; body: string; published: boolean;
  views: number; helpful_yes: number; helpful_no: number; author_name: string; created_at: Date; updated_at: Date;
};

export async function listArticles(ws: string, opts: { q?: string; publishedOnly?: boolean } = {}) {
  const q = (opts.q ?? "").trim().slice(0, 100);
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await sql()`select * from hd_articles where workspace_id = ${ws}
      and (${!opts.publishedOnly} or published)
      and (${q} = '' or title ilike ${like} or body ilike ${like} or category ilike ${like})
    order by category, title limit 500`;
  return rows as unknown as Article[];
}

export async function getArticle(ws: string, id: string) {
  if (!UUID.test(id)) return null;
  const [a] = await sql()`select * from hd_articles where id = ${id} and workspace_id = ${ws}`;
  return (a ?? null) as Article | null;
}

/** A published article for the help centre; counts one view. */
export async function publicArticle(ws: string, slug: string) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const [a] = await sql()`update hd_articles set views = views + 1
    where workspace_id = ${ws} and slug = ${slug} and published returning *`;
  return (a ?? null) as Article | null;
}

export async function saveArticle(ws: string, author: string, input: {
  id?: string; title: string; category: string; body: string; published: boolean;
}) {
  const title = clean(input.title, 140);
  const category = clean(input.category, 40) || "General";
  const body = clean(input.body, 20000);
  if (!title) return { error: "Please give the article a title." };
  if (body.length < 20) return { error: "Please write at least a few sentences." };
  if (input.id) {
    if (!UUID.test(input.id)) return { error: "Article not found." };
    // The slug stays the same on edit, so links already sent to customers keep working.
    const [a] = await sql()`update hd_articles set title = ${title}, category = ${category}, body = ${body},
      published = ${input.published}, updated_at = now() where id = ${input.id} and workspace_id = ${ws} returning id`;
    return a ? { ok: true as const, id: a.id as string } : { error: "Article not found." };
  }
  const base = slugify(title);
  const taken = new Set((await sql()`select slug from hd_articles where workspace_id = ${ws} and slug like ${`${base}%`}`).map((r) => r.slug as string));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  const [a] = await sql()`insert into hd_articles (workspace_id, slug, title, category, body, published, author_name)
    values (${ws}, ${slug}, ${title}, ${category}, ${body}, ${input.published}, ${clean(author, 80)}) returning id`;
  return { ok: true as const, id: a!.id as string };
}

export async function deleteArticle(ws: string, id: string) {
  if (!UUID.test(id)) return;
  await sql()`delete from hd_articles where id = ${id} and workspace_id = ${ws}`;
}

export async function articleFeedback(ws: string, slug: string, helpful: boolean) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return;
  if (helpful) await sql()`update hd_articles set helpful_yes = helpful_yes + 1 where workspace_id = ${ws} and slug = ${slug} and published`;
  else await sql()`update hd_articles set helpful_no = helpful_no + 1 where workspace_id = ${ws} and slug = ${slug} and published`;
}

/** Articles that fit a question. Agents see drafts too (marked); customers only see published ones. */
export async function suggestArticles(ws: string, question: string, opts: { publishedOnly: boolean; limit?: number }) {
  const all = await listArticles(ws, { publishedOnly: opts.publishedOnly });
  return rankArticles(question.slice(0, 4000), all, opts.limit ?? 3).map((r) => ({
    id: r.article.id, slug: r.article.slug, title: r.article.title, category: r.article.category,
    published: r.article.published, words: r.words,
  }));
}

export async function categories(ws: string) {
  const rows = await sql()`select category, count(*)::int as n from hd_articles where workspace_id = ${ws} group by category order by category`;
  return rows as unknown as { category: string; n: number }[];
}
