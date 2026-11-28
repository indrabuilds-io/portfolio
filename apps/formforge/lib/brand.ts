import type { Brand } from "@p10/core/ui/shell.tsx";
import type { NavItem } from "@p10/core/ui/client.tsx";
import type { CreateItem } from "@p10/core/ui/command.tsx";
import type { HelpContent } from "@p10/core/ui/help.tsx";
import type { NotificationKind } from "@p10/core/prefs-rules.ts";

export const brand: Brand = {
  name: "FormForge",
  icon: "list",
  accent: "#7c3aed",
  accent2: "#2563eb",
  tagline: "Forms people finish",
};

export const nav: NavItem[] = [{ href: "/app", label: "Forms", icon: "list" }];

/** "Create" commands in the Ctrl+K command centre (each opens the screen with that form). */
export const create: CreateItem[] = [
  { label: "New form", href: "/app" },
];

/** The Help page's quick start and app-specific troubleshooting (shared answers are in packages/core/src/ui/help.tsx). */
export const help: HelpContent = {
  start: [
    "Describe your form in one sentence, or start from a template.",
    "Add questions, show-if rules and pages.",
    "Share the link or embed it on your site.",
    "Read answers as charts, export CSV, or send them to a webhook."
  ],
  faq: [
    {
      q: "Why did a question not appear for someone?",
      a: "It has a show-if rule and their earlier answer did not match. The server applies the same rules."
    },
    {
      q: "Where did old answers go?",
      a: "Forms with a retention limit delete answers older than that limit automatically."
    }
  ]
};

/** Notification types people can turn off in Preferences (G2e). */
export const notificationKinds: NotificationKind[] = [
  { key: "response", label: "A form gets new answers" },
];
