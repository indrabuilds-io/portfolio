import { redirect } from "next/navigation";
import { getPrefs } from "@p10/core/notify.ts";
import { auth } from "@/lib/auth.ts";
import { nav } from "@/lib/brand.ts";

/** Where sign-in lands: the start page chosen in Preferences, else the home screen. */
export default async function Start() {
  const s = await auth.requireSession();
  const p = (await getPrefs(auth.app, s.userId)).startPage;
  redirect(p && nav.some((n) => n.href === p) ? p : "/app");
}
