import { auth } from "@/lib/auth.ts";

/** "Download my data": everything stored for the signed-in workspace, as JSON. */
export async function GET() {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const data = await auth.exportAccount(s);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${auth.app}-my-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    },
  });
}
