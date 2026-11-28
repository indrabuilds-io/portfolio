import { createdAfterStart, type OnboardingStep } from "@p10/core/onboarding-types.ts";

/** Getting-started steps (G2d). Checks run against the real schema in packages/core/tests/app-search.test.ts. */
export const ONBOARDING: OnboardingStep[] = [
  { id: "client", title: "Add a client", text: "Each client gets a private space and link.", href: "/app", check: createdAfterStart("cs_clients", "") },
  { id: "open_client", title: "Open a client's space", text: "Files, milestones, requests and progress.", href: "/app", visit: /^\/app\/c\// },
  { id: "approval", title: "Ask for an approval", text: "The client approves or comments from their link.", href: "/app", check: createdAfterStart("cs_approvals", "") },
];
