import { createdAfterStart, type OnboardingStep } from "@p10/core/onboarding-types.ts";

/** Getting-started steps (G2d). Checks run against the real schema in packages/core/tests/app-search.test.ts. */
export const ONBOARDING: OnboardingStep[] = [
  { id: "form", title: "Create a form", text: "Describe it in one sentence or pick a template.", href: "/app", check: createdAfterStart("ff_forms", "") },
  { id: "open_form", title: "Open a form", text: "Build, read answers, analytics, share.", href: "/app", visit: /^\/app\/f\// },
  { id: "publish", title: "Edit and publish a form", text: "Then share its link or embed it.", href: "/app", check: createdAfterStart("ff_forms", "r.status = 'published'", "updated_at") },
];
