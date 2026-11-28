import { auth } from "@/lib/auth.ts";
import { listProducts, toCsv } from "@/lib/inventory.ts";

/** Stock list as CSV (opens in Excel / Google Sheets). Signed-in workspace only. */
export async function GET() {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const csv = toCsv(await listProducts(s.workspaceId));
  const day = new Date().toISOString().slice(0, 10);
  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="stock-${day}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
