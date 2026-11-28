import { createdAfterStart, type OnboardingStep } from "@p10/core/onboarding-types.ts";

/** Getting-started steps (G2d). Checks run against the real schema in packages/core/tests/app-search.test.ts. */
export const ONBOARDING: OnboardingStep[] = [
  { id: "open_ticket", title: "Open a ticket", text: "See the customer's history and suggested articles.", href: "/app", visit: /^\/app\/t\// },
  { id: "reply", title: "Send a reply", text: "Draft one, check it, send it.", href: "/app", check: createdAfterStart("hd_messages", "r.kind = 'reply'") },
  { id: "article", title: "Write a help article", text: "Customers find answers before they write in.", href: "/app/kb/new", check: createdAfterStart("hd_articles", "") },
];
