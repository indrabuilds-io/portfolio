import { createdAfterStart, type OnboardingStep } from "@p10/core/onboarding-types.ts";

/** Getting-started steps (G2d). Checks run against the real schema in packages/core/tests/app-search.test.ts. */
export const ONBOARDING: OnboardingStep[] = [
  { id: "upload", title: "Upload a file to clean", text: "CSV or Excel.", href: "/app", check: createdAfterStart("dc_datasets", "") },
  { id: "clean", title: "Apply a cleaning step", text: "Preview the change first, then apply it.", href: "/app", check: createdAfterStart("dc_datasets", "jsonb_array_length(r.steps) > 0", "updated_at") },
  { id: "report", title: "Open a processing report", text: "Every step and what it changed.", href: "/app", visit: /^\/app\/d\/[^\/]+\/report$/ },
];
