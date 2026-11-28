import type { Brand } from "@p10/core/ui/shell.tsx";
import type { NavItem } from "@p10/core/ui/client.tsx";
import type { CreateItem } from "@p10/core/ui/command.tsx";
import type { HelpContent } from "@p10/core/ui/help.tsx";
import type { NotificationKind } from "@p10/core/prefs-rules.ts";

export const brand: Brand = {
  name: "ClientSpace",
  icon: "briefcase",
  accent: "#0f766e",
  accent2: "#16a34a",
  tagline: "One private space per client",
};

export const nav: NavItem[] = [
  { href: "/app", label: "Clients", icon: "briefcase" },
  { href: "/app/approvals", label: "Approvals", icon: "check" },
  { href: "/app/brand", label: "Brand", icon: "sparkles" },
];

/** "Create" commands in the Ctrl+K command centre (each opens the screen with that form). */
export const create: CreateItem[] = [
  { label: "New client", href: "/app" },
];

/** The Help page's quick start and app-specific troubleshooting (shared answers are in packages/core/src/ui/help.tsx). */
export const help: HelpContent = {
  start: [
    "Create a space for a client.",
    "Share files, ask for files and add milestones.",
    "Send the client their private link: they approve or comment without an account.",
    "The progress hub shows the client what is done and what they still owe."
  ],
  faq: [
    {
      q: "The client’s link says it expired",
      a: "Links expire after the number of days set for that client. Make a new link on the client page; the old one stops working."
    },
    {
      q: "Does the client need an account?",
      a: "No. The private link is their access, which is why it can expire and be replaced."
    }
  ]
};

/** Notification types people can turn off in Preferences (G2e). */
export const notificationKinds: NotificationKind[] = [
  { key: "client_decision", label: "A client approves or asks for changes" },
];
