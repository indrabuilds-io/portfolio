import { InvitePage } from "@p10/core/ui/team-view.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { acceptInviteAction } from "../../account-actions.ts";

export const metadata = { title: "Join a workspace", robots: { index: false } };

export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <InvitePage brand={brand} action={acceptInviteAction} token={token} info={await auth.inviteInfo(token)} />;
}
