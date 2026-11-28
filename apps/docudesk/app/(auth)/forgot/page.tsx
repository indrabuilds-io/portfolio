import { ForgotPage } from "@p10/core/ui/team-view.tsx";
import { brand } from "@/lib/brand.ts";
import { forgotAction } from "../../account-actions.ts";

export const metadata = { title: "Forgot password" };

export default function Forgot() {
  return <ForgotPage brand={brand} action={forgotAction} />;
}
