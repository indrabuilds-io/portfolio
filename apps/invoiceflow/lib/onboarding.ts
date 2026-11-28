import { createdAfterStart, type OnboardingStep } from "@p10/core/onboarding-types.ts";

/** Getting-started steps (G2d). Checks run against the real schema in packages/core/tests/app-search.test.ts. */
export const ONBOARDING: OnboardingStep[] = [
  { id: "client", title: "Add a client", text: "Name and email for invoices.", href: "/app/clients", check: createdAfterStart("iv_clients", "") },
  { id: "invoice", title: "Create an invoice", text: "Or start from an estimate.", href: "/app/invoices", check: createdAfterStart("iv_invoices", "r.kind = 'invoice'") },
  { id: "payment", title: "Record a payment", text: "The tracker updates the client's history.", href: "/app/invoices", check: createdAfterStart("iv_payments", "") },
];
