import { PageHead } from "@p10/core/ui/shell.tsx";
import { ArticleForm } from "@/components/kb-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { categories } from "@/lib/kb.ts";

export const metadata = { title: "New article" };

export default async function NewArticle() {
  const s = await auth.requireSession();
  const cats = await categories(s.workspaceId);
  return (
    <>
      <PageHead title="New article" sub="Write it the way you would explain it to a customer: short steps, plain words." />
      <ArticleForm categories={cats.map((c) => c.category)} />
    </>
  );
}
