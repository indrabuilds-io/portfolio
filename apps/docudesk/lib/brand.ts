import type { Brand } from "@p10/core/ui/shell.tsx";
import type { NavItem } from "@p10/core/ui/client.tsx";
import type { CreateItem } from "@p10/core/ui/command.tsx";
import type { HelpContent } from "@p10/core/ui/help.tsx";
import type { NotificationKind } from "@p10/core/prefs-rules.ts";

export const brand: Brand = {
  name: "DocuDesk",
  icon: "file",
  accent: "#2e6aff",
  accent2: "#7a5cff",
  tagline: "Your team's documents, instantly searchable",
};

export const nav: NavItem[] = [
  { href: "/app", label: "Documents", icon: "folder" },
  { href: "/app/ask", label: "Ask your docs", icon: "sparkles" },
  { href: "/app/activity", label: "Activity", icon: "clock" },
];

/** "Create" commands in the Ctrl+K command centre (each opens the screen with that form). */
export const create: CreateItem[] = [
  { label: "Upload a document", href: "/app" },
];

/** The Help page's quick start and app-specific troubleshooting (shared answers are in packages/core/src/ui/help.tsx). */
export const help: HelpContent = {
  start: [
    "Upload a PDF, Word or text file.",
    "Its text is read and indexed page by page.",
    "Search with normal words, or ask a question on “Ask your docs”.",
    "Open the answer at the exact page it came from."
  ],
  faq: [
    {
      q: "Why does an answer say “Not verified”?",
      a: "It did not cite a passage from your documents, so check it before relying on it. Answers that quote a page are sourced."
    },
    {
      q: "Why was my upload refused?",
      a: "Files are checked by their contents, not their name: PDF, Word (.docx) and text files are accepted, and the same file twice is refused as a duplicate."
    },
    {
      q: "Where did a deleted document go?",
      a: "It moved to the trash and can be restored for 30 days."
    }
  ]
};

/** Notification types people can turn off in Preferences (G2e). */
export const notificationKinds: NotificationKind[] = [
  { key: "upload", label: "A teammate uploads a document" },
  { key: "share_opened", label: "Someone opens a share link you made" },
];
