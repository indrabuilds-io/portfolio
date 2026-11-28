import { auth } from "@/lib/auth.ts";
import { toCsv } from "@/lib/csv.ts";
import { cleaned, getDataset } from "@/lib/datasets.ts";
import { writeXlsx } from "@/lib/xlsx.ts";
import { logHistory } from "@/lib/g11.ts";

/** Downloads the cleaned data as CSV or Excel. Signed-in workspace only. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth.getSession();
  if (!s) return new Response("Sign in required", { status: 401 });
  const d = await getDataset(s.workspaceId, (await params).id);
  if (!d) return new Response("Not found", { status: 404 });
  const { table } = cleaned(d);
  const xlsx = new URL(req.url).searchParams.get("format") === "xlsx";
  await logHistory(s.workspaceId, d.id, s.name, "export", `${xlsx ? "Excel" : "CSV"} · ${table.rows.length.toLocaleString("en")} rows, ${d.steps.length} steps`, d.steps, table.rows.length);
  const base = d.name.replace(/[^\w\- ]/g, "").trim().replace(/\s+/g, "-") || "data";
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (xlsx) {
    return new Response(Buffer.from(writeXlsx(table.headers, table.rows)), {
      headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${base}-clean.xlsx"` },
    });
  }
  return new Response(`﻿${toCsv(table)}`, {
    headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${base}-clean.csv"` },
  });
}
