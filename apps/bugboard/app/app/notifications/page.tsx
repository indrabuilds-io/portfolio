import { getPrefs, listNotifications } from "@p10/core/notify.ts";
import { NotificationsView } from "@p10/core/ui/notifications.tsx";
import { auth } from "@/lib/auth.ts";
import { notificationKinds } from "@/lib/brand.ts";
import { markAllNotificationsAction, openNotificationAction } from "../../account-actions.ts";

export const metadata = { title: "Notifications" };

export default async function Notifications() {
  const s = await auth.requireSession();
  return <NotificationsView rows={await listNotifications(s)} kinds={notificationKinds} timeZone={(await getPrefs(auth.app, s.userId)).timeZone}
    open={openNotificationAction} markAll={markAllNotificationsAction} sub="Bugs assigned to you and reports from the public form." />;
}
