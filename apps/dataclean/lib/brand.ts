import type { Brand } from "@p10/core/ui/shell.tsx";
import type { NavItem } from "@p10/core/ui/client.tsx";
import type { CreateItem } from "@p10/core/ui/command.tsx";
import type { HelpContent } from "@p10/core/ui/help.tsx";
import type { NotificationKind } from "@p10/core/prefs-rules.ts";

export const brand: Brand = {
  name: "DataClean Studio",
  icon: "bolt",
  accent: "#c026d3",
  accent2: "#f59e0b",
  tagline: "Messy spreadsheets in, clean data out",
};

export const nav: NavItem[] = [{ href: "/app", label: "Datasets", icon: "file" }];

/** "Create" commands in the Ctrl+K command centre (each opens the screen with that form). */
export const create: CreateItem[] = [
  { label: "Upload a file to clean", href: "/app" },
];

/** The Help page's quick start and app-specific troubleshooting (shared answers are in packages/core/src/ui/help.tsx). */
export const help: HelpContent = {
  start: [
    "Upload a CSV or Excel file.",
    "Look at the quality score and recommended fixes.",
    "Preview each change, then apply it.",
    "Export the clean data and a processing report."
  ],
  faq: [
    {
      q: "Can I reuse my steps on next month’s file?",
      a: "Yes: save them as a recipe. The column check warns when the new file’s columns differ."
    },
    {
      q: "Why did an exported cell change at the start?",
      a: "Cells that begin like a formula (=, +, -, @) are made safe so spreadsheet programs do not run them."
    }
  ]
};

/** Notification types people can turn off in Preferences (G2e). */
export const notificationKinds: NotificationKind[] = [
  { key: "upload", label: "A teammate uploads a dataset" },
];
