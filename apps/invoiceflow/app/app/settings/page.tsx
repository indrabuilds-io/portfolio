import { PageHead } from "@p10/core/ui/shell.tsx";
import { SettingsForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { getSettings } from "@/lib/invoices.ts";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const s = await auth.requireSession();
  const settings = await getSettings(s.workspaceId);
  return (
    <>
      <PageHead title="Settings" sub="These details appear on every invoice." />
      <div className="card card-pad" style={{ maxWidth: 760 }}>
        <SettingsForm s={settings as unknown as Record<string, string | number>} />
      </div>
    </>
  );
}
