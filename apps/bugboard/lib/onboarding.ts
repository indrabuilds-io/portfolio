import { createdAfterStart, type OnboardingStep } from "@p10/core/onboarding-types.ts";

/** Getting-started steps (G2d). Checks run against the real schema in packages/core/tests/app-search.test.ts. */
export const ONBOARDING: OnboardingStep[] = [
  { id: "report", title: "Report a bug", text: "Steps, expected vs actual, a screenshot.", href: "/app/new", check: createdAfterStart("bb_bugs", "") },
  { id: "open_bug", title: "Open a bug", text: "See the report check and its history.", href: "/app", visit: /^\/app\/b\// },
  { id: "release", title: "Add a release", text: "Fixed bugs go into the next release.", href: "/app/releases", check: createdAfterStart("bb_releases", "") },
];
