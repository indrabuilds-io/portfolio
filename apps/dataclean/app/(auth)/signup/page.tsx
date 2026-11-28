import { redirect } from "next/navigation";
import { AuthPage } from "@p10/core/ui/shell.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { demoAction, signUpAction } from "../../actions.ts";

export const metadata = { title: "Create account" };

export default async function Signup() {
  if (await auth.getSession()) redirect("/app");
  return <AuthPage brand={brand} mode="signup" action={signUpAction} demo={demoAction} />;
}
