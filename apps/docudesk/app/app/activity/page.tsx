import Link from "next/link";
import { Empty, PageHead } from "@p10/core/ui/shell.tsx";
import { Icon, type IconName } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";
import { recentActivity } from "@/lib/docs.ts";

export const metadata = { title: "Activity" };

const LABEL: Record<string, { icon: IconName; verb: string }> = {
  upload: { icon: "upload", verb: "uploaded" },
  rename: { icon: "file", verb: "renamed" },
  move: { icon: "folder", verb: "moved" },
  delete: { icon: "trash", verb: "deleted forever" },
  trash: { icon: "trash", verb: "moved to the trash" },
  restore: { icon: "arrowLeft", verb: "restored" },
  empty: { icon: "trash", verb: "emptied the trash:" },
  version: { icon: "upload", verb: "uploaded a new version of" },
  share: { icon: "external", verb: "created a share link for" },
  unshare: { icon: "x", verb: "turned off" },
  "restore-version": { icon: "clock", verb: "restored an older version of" },
  archive: { icon: "briefcase", verb: "archived" },
  unarchive: { icon: "briefcase", verb: "unarchived" },
  folder: { icon: "folder", verb: "created folder" },
};

function ago(d: Date) {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (s < 60) return "just now";
  if (s < 3600) return rtf.format(-Math.round(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  return rtf.format(-Math.round(s / 86400), "day");
}

export default async function ActivityPage() {
  const s = await auth.requireSession();
  const items = await recentActivity(s.workspaceId, 60);
  return (
    <>
      <PageHead title="Activity" sub="Everything that changed in this workspace" />
      <div className="card">
        {items.length === 0 ? (
          <Empty icon="clock" title="Nothing yet" sub="Uploads and changes will show up here." />
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {items.map((a, i) => {
              const l = LABEL[a.action] ?? { icon: "file" as IconName, verb: a.action };
              return (
                <li key={i} className="row" style={{ padding: "14px 18px", borderBottom: i < items.length - 1 ? "1px solid var(--line)" : 0, gap: 14 }}>
                  <span className="avatar"><Icon name={l.icon} size={15} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{a.user_name ?? "Someone"}</strong> {l.verb}{" "}
                    {a.document_id ? <Link href={`/app/doc/${a.document_id}`} style={{ color: "var(--accent-text)", fontWeight: 600 }}>{a.detail}</Link> : <strong>{a.detail}</strong>}
                  </div>
                  <span className="faint">{ago(a.created_at)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
