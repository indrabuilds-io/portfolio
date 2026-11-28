import { headers } from "next/headers";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { auth } from "@/lib/auth.ts";

export const metadata = { title: "Support form" };

export default async function Portal() {
  const s = await auth.requireSession();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const link = `${origin}/help/${s.workspaceId}`;
  return (
    <>
      <PageHead title="Support form" sub="Share this link with customers. New requests land in your inbox." />
      <div className="card card-pad stack" style={{ maxWidth: 720 }}>
        <label className="field">
          <span className="label">Your public form link</span>
          <input className="input mono" readOnly value={link} aria-label="Public form link" />
        </label>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <a href={`/help/${s.workspaceId}`} target="_blank" rel="noopener" className="btn btn-primary">
            <Icon name="external" size={16} /> Open the form
          </a>
          <a href={`/help/${s.workspaceId}/articles`} target="_blank" rel="noopener" className="btn">
            <Icon name="file" size={16} /> Open the help centre
          </a>
        </div>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
          <li>Customers get a private status page where they can follow the conversation and reply.</li>
          <li>While customers type, the form suggests published help articles that may answer them first.</li>
          <li>Internal notes are never shown to customers.</li>
          <li>The form is protected against bots and limits repeated sending.</li>
        </ul>
      </div>
    </>
  );
}
