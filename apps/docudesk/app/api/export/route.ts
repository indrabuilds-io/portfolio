import { auth } from "@/lib/auth.ts";
import { exportCsv } from "@/lib/docs.ts";

/** The workspace's document list as CSV (not the files themselves). */
export async function GET() {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  return new Response(await exportCsv(s.workspaceId), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="documents-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
