import { aiAvailable } from "@p10/core/ai.ts";
import { aiUsageSummary } from "@p10/core/ai-feedback.ts";
import { AUDIT_LABEL } from "@p10/core/audit.ts";
import { getPrefs } from "@p10/core/notify.ts";
import { PrefsSection } from "@p10/core/ui/prefs.tsx";
import { nav, notificationKinds } from "@/lib/brand.ts";
import { AiUsageSection } from "@p10/core/ui/ai-usage.tsx";
import { DeleteAccountForm } from "@p10/core/ui/account.tsx";
import { AccountView } from "@p10/core/ui/shell.tsx";
import { SecuritySection, TeamSection, type TeamActions } from "@p10/core/ui/team-view.tsx";
import { auth } from "@/lib/auth.ts";
import * as a from "../../account-actions.ts";

export const metadata = { title: "Account" };

const actions: TeamActions = {
  invite: a.inviteAction, revoke: a.revokeInviteAction, setRole: a.setRoleAction,
  twoStepStart: a.twoStepStartAction, twoStepConfirm: a.twoStepConfirmAction, switchWorkspace: a.switchWorkspaceAction,
};

export default async function AccountPage() {
  const s = await auth.requireSession();
  const prefs = await getPrefs(auth.app, s.userId);
  return <AccountView session={s} activity={await auth.activity(s)} labels={AUDIT_LABEL} timeZone={prefs.timeZone}
    prefs={<PrefsSection prefs={prefs} kinds={notificationKinds} pages={nav} action={a.savePrefsAction} />}
    team={<TeamSection session={s} data={await auth.team(s)} actions={actions} />}
    security={<SecuritySection on={await auth.twoStepOn(s)} actions={actions} demo={s.isDemo} />}
    ai={s.role === "owner" || s.role === "admin" ? <AiUsageSection data={await aiUsageSummary(s.workspaceId)} keySet={aiAvailable()} /> : undefined}
    deleteForm={<DeleteAccountForm action={a.deleteAccountAction} demo={s.isDemo} />} />;
}
