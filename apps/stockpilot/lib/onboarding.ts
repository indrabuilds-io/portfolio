import { createdAfterStart, type OnboardingStep } from "@p10/core/onboarding-types.ts";

/** Getting-started steps (G2d). Checks run against the real schema in packages/core/tests/app-search.test.ts. */
export const ONBOARDING: OnboardingStep[] = [
  { id: "product", title: "Add a product", text: "With a reorder point and supplier.", href: "/app/products", check: createdAfterStart("sp_products", "") },
  { id: "order", title: "Create an order", text: "A purchase order or a sales order.", href: "/app/orders", check: createdAfterStart("sp_orders", "") },
  { id: "count", title: "Start a stock count", text: "Count blind, then apply the differences.", href: "/app/counts", check: createdAfterStart("sp_counts", "") },
];
