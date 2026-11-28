import { createdAfterStart, type OnboardingStep } from "@p10/core/onboarding-types.ts";

/** Getting-started steps (G2d). Checks run against the real schema in packages/core/tests/app-search.test.ts. */
export const ONBOARDING: OnboardingStep[] = [
  { id: "upload", title: "Upload a document", text: "A PDF, Word or text file of your own.", href: "/app", check: createdAfterStart("dd_documents", "") },
  { id: "ask", title: "Ask your documents a question", text: "The answer shows the page it came from.", href: "/app/ask", visit: /^\/app\/ask/ },
  { id: "compare", title: "Compare two versions", text: "See exactly what changed, line by line.", href: "/app/compare", visit: /^\/app\/compare/ },
];
