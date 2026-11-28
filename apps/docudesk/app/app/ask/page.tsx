import { PageHead } from "@p10/core/ui/shell.tsx";
import { AskChat } from "@/components/AskChat.tsx";
import { auth } from "@/lib/auth.ts";
import { stats } from "@/lib/docs.ts";

export const metadata = { title: "Ask your docs" };

export default async function AskPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await auth.requireSession();
  const initial = ((await searchParams).q ?? "").trim().slice(0, 300);
  const st = await stats(s.workspaceId);
  const suggestions = s.isDemo
    ? [
        "How many vacation days do employees get?",
        "What is the notice period to end the Acme contract?",
        "What was Q3 revenue?",
        "What is the hotel limit per night?",
      ]
    : ["What are the key dates?", "Who are the parties?", "What are the payment terms?"];
  return (
    <>
      <PageHead title="Ask your docs" sub={`Searches ${st.docs} documents and ${st.pages} pages`} />
      <AskChat suggestions={suggestions} aiOn={!!process.env.ANTHROPIC_API_KEY} initial={initial} />
    </>
  );
}
