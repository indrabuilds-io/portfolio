import { notFound } from "next/navigation";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { ArticleForm, DeleteArticleButton } from "@/components/kb-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { categories, getArticle } from "@/lib/kb.ts";

export const metadata = { title: "Edit article" };

export default async function EditArticle({ params }: { params: Promise<{ id: string }> }) {
  const s = await auth.requireSession();
  const a = await getArticle(s.workspaceId, (await params).id);
  if (!a) notFound();
  const cats = await categories(s.workspaceId);
  const votes = a.helpful_yes + a.helpful_no;
  return (
    <>
      <PageHead title="Edit article" sub={`${a.views} views · ${votes ? `${a.helpful_yes} of ${votes} found it helpful` : "no feedback yet"}`}>
        {a.published && (
          <a href={`/help/${s.workspaceId}/articles/${a.slug}`} target="_blank" rel="noopener" className="btn">
            <Icon name="external" size={16} /> View in help centre
          </a>
        )}
        <DeleteArticleButton id={a.id} title={a.title} />
      </PageHead>
      <ArticleForm categories={cats.map((c) => c.category)} article={a} />
    </>
  );
}
