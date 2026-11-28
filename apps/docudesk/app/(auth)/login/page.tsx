import { redirect } from "next/navigation";
import { AuthPage } from "@p10/core/ui/shell.tsx";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { demoAction, signInAction } from "../../actions.ts";

export const metadata = { title: "Sign in" };

export default async function Login() {
  if (await auth.getSession()) redirect("/app");
  return <AuthPage brand={brand} mode="login" action={signInAction} demo={demoAction} />;
}
