import { onboardingView } from "@p10/core/onboarding.ts";
import { OnboardingCard } from "@p10/core/ui/onboarding.tsx";
import { skipOnboardingAction } from "@/app/account-actions.ts";
import { auth } from "@/lib/auth.ts";
import { brand } from "@/lib/brand.ts";
import { ONBOARDING } from "@/lib/onboarding.ts";

/** Getting-started checklist on the home screen (logic in packages/core/src/onboarding.ts). */
export async function OnboardingSlot() {
  const s = await auth.requireSession();
  return <OnboardingCard name={brand.name} view={await onboardingView(auth.app, s, ONBOARDING)} skip={skipOnboardingAction} />;
}
