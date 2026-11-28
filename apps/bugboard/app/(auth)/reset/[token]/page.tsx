import { ResetPage } from "@p10/core/ui/team-view.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { resetAction } from "../../../account-actions.ts";

export const metadata = { title: "Choose a new password", robots: { index: false } };

export default async function Reset({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ResetPage brand={brand} action={resetAction} token={token} valid={await auth.resetValid(token)} />;
}
