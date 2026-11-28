import "server-only";
import { recentActivity, stats, unreadableCount } from "./docs.ts";

/**
 * U5 dashboard data (UI/UX plan part 6, DocuDesk): processing status and recent activity.
 * Reuses the library's own queries, so restricted folders (G5) stay hidden from members here too.
 */
export async function overview(ws: string) {
  const [st, unreadable, recent] = await Promise.all([stats(ws), unreadableCount(ws), recentActivity(ws, 4)]);
  return {
    total: st.docs,
    unreadable,
    recent: recent.map((r, i) => ({ id: i, action: r.action, detail: r.detail, created_at: r.created_at, who: r.user_name })),
  };
}
