/**
 * G8 pure rules (unit tested): starter kits for a new project, the client setup checklist, who may see a
 * restricted client, and brand values.
 */

export type Kit = { name: string; milestones: string[]; requests: [title: string, note: string][] };

/** A new project can start from a kit: milestones the client sees, and the first files you ask for. */
export const KITS: Record<string, Kit> = {
  website: {
    name: "Website",
    milestones: ["Kick-off call", "Sitemap and content plan", "Design", "Build", "Review and launch"],
    requests: [["Logo files", "Vector (SVG/PDF) or large PNG."], ["Brand colours and fonts", "A brand guide is perfect."], ["Page texts", "One document per page is fine."]],
  },
  branding: {
    name: "Branding",
    milestones: ["Discovery questionnaire", "Moodboard", "Logo concepts", "Final logo and brand guide"],
    requests: [["Examples you like", "Logos or brands you admire, and why."], ["Current logo", "If you have one."]],
  },
  marketing: {
    name: "Marketing campaign",
    milestones: ["Brief agreed", "Concepts", "Production", "Campaign live", "Results report"],
    requests: [["Campaign brief", "Goal, audience, budget and dates."], ["Product photos", "High resolution, if you have them."]],
  },
  blank: { name: "Blank project", milestones: [], requests: [] },
};

export const isKit = (k: unknown): k is keyof typeof KITS => typeof k === "string" && Object.hasOwn(KITS, k);

/** Owners and admins see every client; everyone else sees open clients and restricted ones they were given. */
export function canSee(role: string, restricted: boolean, assigned: boolean) {
  return role === "owner" || role === "admin" || !restricted || assigned;
}
export const canManageAccess = (role: string) => role === "owner" || role === "admin";

export type SetupState = { projects: number; milestones: number; requests: number; accessSet: boolean; linkShared: boolean; welcomed: boolean };

/** The client setup checklist after "New client": each step is done when the data says so, never by a click alone. */
export function setupSteps(s: SetupState) {
  const steps = [
    { key: "project", title: "Start the first project", done: s.projects > 0 && (s.milestones > 0 || s.requests > 0) },
    { key: "access", title: "Choose who can see it and what the client may do", done: s.accessSet },
    { key: "share", title: "Send the portal link with a welcome note", done: s.linkShared },
    { key: "welcome", title: "Client opens the portal", done: s.welcomed },
  ];
  const done = steps.filter((x) => x.done).length;
  return { steps, done, total: steps.length, next: steps.find((x) => !x.done)?.key ?? null };
}

/** The welcome note the agency copies and sends; the portal link goes in last so it is easy to spot. */
export function welcomeNote(contact: string, agency: string, sender: string, link: string, canApprove: boolean) {
  const first = contact.split(" ")[0] || contact;
  return [
    `Hi ${first},`,
    "",
    `Here is your private space with ${agency}. In it you can follow progress, send us files we ask for${canApprove ? ", and approve work" : ", and see work as it is ready"}.`,
    "No account or password needed: just keep this link private.",
    "",
    link,
    "",
    `Thanks,`,
    sender,
  ].join("\n");
}

export const ACCENT = /^#[0-9a-f]{6}$/i;
/** The name the client sees: the brand name when set, else the workspace name. */
export const brandName = (brand: { agency_name: string } | null, workspace: string) => brand?.agency_name.trim() || workspace;

/** Logos: PNG, JPEG or WebP only (no SVG: it can run scripts), up to 300 KB. */
export const LOGO_MAX = 300 * 1024;
export function logoError(mime: string | null, size: number) {
  if (!mime || !["image/png", "image/jpeg", "image/webp"].includes(mime)) return "Use a PNG, JPEG or WebP image for the logo.";
  if (size > LOGO_MAX) return "The logo can be up to 300 KB.";
  return null;
}
