import type { ReactNode } from "react";
import { runSearch } from "@p10/core/search.ts";
import { AppShell } from "@p10/core/ui/shell.tsx";
import { markVisit } from "@p10/core/onboarding.ts";
import { flagOn, track } from "@p10/core/usage.ts";
import { auth } from "@/lib/auth.ts";
import { brand, create, nav } from "@/lib/brand.ts";
import { ONBOARDING } from "@/lib/onboarding.ts";
import { SEARCH } from "@/lib/search.ts";
import { signOutAction } from "../actions.ts";
import { runEscalations, unreadCount } from "@/lib/alerts.ts";

/** Ctrl+K record search: signed-in only, always inside the caller's workspace. */
async function searchAction(q: string) {
  "use server";
  const s = await auth.requireSession();
  return runSearch(auth.app, s.workspaceId, SEARCH, q);
}

/** Anonymous usage event (name + screen shape only; see packages/core/src/usage-rules.ts). */
async function trackAction(name: string, path: string) {
  "use server";
  const s = await auth.getSession();
  if (!s) return;
  await track(auth.app, name, path);
  if (name === "page_view") await markVisit(auth.app, s, ONBOARDING, path); // getting-started "visit" steps
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await auth.requireSession();
  await runEscalations(session.workspaceId);
  const unread = await unreadCount(session.workspaceId, session.userId);
  const items = nav.map((n) => (n.href === "/app/notifications" ? { ...n, count: unread } : n));
  const command = (await flagOn(auth.app, "command_centre")) ? { app: auth.app, create, search: searchAction, track: trackAction } : undefined;
  return (
    <AppShell brand={brand} nav={items} session={session} signOut={signOutAction} command={command}>
      {children}
    </AppShell>
  );
}
