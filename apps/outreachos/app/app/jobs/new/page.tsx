import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { CsvImportForm, PasteJobForm } from "@/components/forms.tsx";
import { FeedImportForm } from "@/components/source-forms.tsx";
import { listSources } from "@/lib/sources.ts";
import { auth } from "@/lib/auth.ts";

export const metadata = { title: "Add jobs" };

export default async function NewJob({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const s = await auth.requireSession();
  const mode = (await searchParams).mode ?? "";
  const csv = mode === "csv";
  const feed = mode === "feed";
  const sources = feed ? (await listSources(s.workspaceId)).filter((x) => x.terms_checked) : [];
  return (
    <>
      <PageHead title="Add jobs" sub="Paste one posting and check what was read, or import many from a CSV or a feed file from a source you checked." />
      <nav className="tabs" aria-label="How to add" style={{ marginBottom: 14 }}>
        <Link href="/app/jobs/new" aria-current={!csv && !feed ? "true" : undefined}>Paste a posting</Link>
        <Link href="/app/jobs/new?mode=csv" aria-current={csv ? "true" : undefined}>Import CSV</Link>
        <Link href="/app/jobs/new?mode=feed" aria-current={feed ? "true" : undefined}>Import feed file</Link>
      </nav>
      {feed ? <FeedImportForm sources={sources.map((x) => ({ id: x.id, name: x.name }))} /> : csv ? <CsvImportForm /> : <PasteJobForm />}
    </>
  );
}
