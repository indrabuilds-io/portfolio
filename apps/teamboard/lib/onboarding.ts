import { createdAfterStart, type OnboardingStep } from "@p10/core/onboarding-types.ts";

/** Getting-started steps (G2d). Checks run against the real schema in packages/core/tests/app-search.test.ts. */
export const ONBOARDING: OnboardingStep[] = [
  { id: "project", title: "Create a project", text: "Blank or from a template.", href: "/app", check: createdAfterStart("tb_projects", "") },
  { id: "task", title: "Add a task", text: "With a due date, priority or a dependency.", href: "/app", check: createdAfterStart("tb_tasks", "") },
  { id: "next", title: "Open “My next best action”", text: "Your open tasks, ranked with reasons.", href: "/app/next", visit: /^\/app\/next$/ },
];
