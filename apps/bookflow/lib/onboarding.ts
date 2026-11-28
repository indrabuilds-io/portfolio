import { createdAfterStart, type OnboardingStep } from "@p10/core/onboarding-types.ts";

/** Getting-started steps (G2d). Checks run against the real schema in packages/core/tests/app-search.test.ts. */
export const ONBOARDING: OnboardingStep[] = [
  { id: "hours", title: "Set your opening hours", text: "Per person, per weekday.", href: "/app/hours", visit: /^\/app\/hours/ },
  { id: "share", title: "Get your booking link", text: "Customers book free times themselves.", href: "/app/share", visit: /^\/app\/share/ },
  { id: "booking", title: "Add a booking", text: "Or make one from your own booking page.", href: "/app", check: createdAfterStart("bf_bookings", "") },
];
