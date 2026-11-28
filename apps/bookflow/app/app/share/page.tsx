import { headers } from "next/headers";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { CopyLink } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";

export const metadata = { title: "Booking page" };

export default async function Share() {
  const s = await auth.requireSession();
  const h = await headers();
  const url = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/book/${s.workspaceId}`;
  return (
    <>
      <PageHead title="Your booking page" sub="Put this link on your website, email signature or Instagram bio." />
      <div className="card card-pad stack" style={{ maxWidth: 760 }}>
        <CopyLink url={url} />
        <div className="row" style={{ flexWrap: "wrap" }}>
          <a href={`/book/${s.workspaceId}`} target="_blank" rel="noopener" className="btn btn-primary"><Icon name="external" size={16} /> Open booking page</a>
        </div>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
          <li>Visitors see free times in their own time zone.</li>
          <li>Two people can never book the same time: each booking is checked again inside a locked database transaction.</li>
          <li>Customers get a confirmation page with a calendar file and a cancel button.</li>
        </ul>
      </div>
    </>
  );
}
