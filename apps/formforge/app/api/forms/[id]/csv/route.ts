import { auth } from "@/lib/auth.ts";
import { toCsv } from "@/lib/fields.ts";
import { getForm, submissions } from "@/lib/forms.ts";

/** Download every answer of one form (team only). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const f = await getForm(s.workspaceId, (await params).id);
  if (!f) return new Response("Not found", { status: 404 });
  const rows = await submissions(s.workspaceId, f.id);
  const name = f.title.replace(/[^\w\- ]/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "form";
  return new Response(toCsv(f.fields, [...rows].reverse()), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-answers.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
