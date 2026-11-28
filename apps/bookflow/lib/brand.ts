import type { Brand } from "@p10/core/ui/shell.tsx";
import type { NavItem } from "@p10/core/ui/client.tsx";
import type { CreateItem } from "@p10/core/ui/command.tsx";
import type { HelpContent } from "@p10/core/ui/help.tsx";
import type { NotificationKind } from "@p10/core/prefs-rules.ts";

export const brand: Brand = {
  name: "BookFlow",
  icon: "clock",
  accent: "#ea580c",
  accent2: "#e11d48",
  tagline: "Online booking that never double-books",
};

export const nav: NavItem[] = [
  { href: "/app", label: "Calendar", icon: "grid" },
  { href: "/app/list", label: "Bookings", icon: "check" },
  { href: "/app/customers", label: "Customers", icon: "users" },
  { href: "/app/messages", label: "Messages", icon: "mail" },
  { href: "/app/services", label: "Services", icon: "tag" },
  { href: "/app/resources", label: "Rooms & equipment", icon: "grid" },
  { href: "/app/hours", label: "Hours & rules", icon: "clock" },
  { href: "/app/share", label: "Booking page", icon: "external" },
];

/** "Create" commands in the Ctrl+K command centre (each opens the screen with that form). */
export const create: CreateItem[] = [
  { label: "Add a booking", href: "/app" },
  { label: "New service", href: "/app/services" },
];

/** The Help page's quick start and app-specific troubleshooting (shared answers are in packages/core/src/ui/help.tsx). */
export const help: HelpContent = {
  start: [
    "Set your services, staff and opening hours.",
    "Share your booking page: customers pick a service and a free time.",
    "The least busy free staff member gets the booking.",
    "Customers can move or cancel within your rules; a freed slot is offered to the waitlist."
  ],
  faq: [
    {
      q: "Why can’t a customer change their booking online?",
      a: "Online changes close a set number of hours before the start (the cancellation window in your settings)."
    },
    {
      q: "Are confirmations and reminders sent?",
      a: "They are queued on the Messages page and not sent until email is set up."
    }
  ]
};

/** Notification types people can turn off in Preferences (G2e). */
export const notificationKinds: NotificationKind[] = [
  { key: "booking", label: "A customer books online" },
  { key: "booking_change", label: "A customer cancels or moves a booking" },
];
