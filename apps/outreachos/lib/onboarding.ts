import { createdAfterStart, type OnboardingStep } from "@p10/core/onboarding-types.ts";

/** Getting-started steps (G2d). Checks run against the real schema in packages/core/tests/app-search.test.ts. */
export const ONBOARDING: OnboardingStep[] = [
  { id: "profile", title: "Check your profile", text: "Skills with evidence power the job match.", href: "/app/profile", visit: /^\/app\/profile/ },
  { id: "job", title: "Add a job", text: "Paste a post; eligibility is read with evidence.", href: "/app/jobs/new", check: createdAfterStart("oo_jobs", "") },
  { id: "pipeline", title: "Move a job in the pipeline", text: "Follow-up reminders are suggested per stage.", href: "/app/pipeline", check: createdAfterStart("oo_stage_history", "", "at") },
];
