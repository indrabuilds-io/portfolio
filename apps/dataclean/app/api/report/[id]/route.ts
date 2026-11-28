import { auth } from "@/lib/auth.ts";
import { getDataset } from "@/lib/datasets.ts";
import { buildReport, reportMarkdown } from "@/lib/report.ts";

/** The processing report as a Markdown file. Signed-in workspace only. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const d = await getDataset(s.workspaceId, (await params).id);
  if (!d) return new Response("Not found", { status: 404 });
  const base = d.name.replace(/[^\w\- ]/g, "").trim().replace(/\s+/g, "-") || "data";
  return new Response(reportMarkdown(buildReport(d)), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="${base}-report.md"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
