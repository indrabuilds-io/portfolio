import { myFeedback } from "@p10/core/feedback.ts";
import { FeedbackForm } from "@p10/core/ui/feedback-form.tsx";
import { HelpView } from "@p10/core/ui/help.tsx";
import { OnboardingAgain } from "@p10/core/ui/onboarding.tsx";
import { onboardingSkipped } from "@p10/core/onboarding.ts";
import { track } from "@p10/core/usage.ts";
import { auth } from "@/lib/auth.ts";
import { brand, help } from "@/lib/brand.ts";
import { feedbackAction, showOnboardingAction } from "../../account-actions.ts";

export const metadata = { title: "Help" };

export default async function HelpPage() {
  const s = await auth.requireSession();
  await track(auth.app, "help_open", "/app/help");
  return <HelpView app={auth.app} brand={brand} help={help} session={s} mine={await myFeedback(auth.app, s)}
    feedbackForm={<FeedbackForm action={feedbackAction} demo={s.isDemo} />}
    onboardingAgain={<OnboardingAgain skipped={await onboardingSkipped(auth.app, s)} show={showOnboardingAction} />} />;
}
