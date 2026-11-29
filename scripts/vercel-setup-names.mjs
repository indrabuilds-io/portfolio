// Shared names for the Vercel scripts (no side effects, safe to import).
export const DOMAIN = "indrabuilds.com";
export const APPS = [
  "home", "docudesk", "helpdesk", "teamboard", "clientspace", "bookflow",
  "stockpilot", "dataclean", "invoiceflow", "bugboard", "formforge", "outreachos",
];
export const projectName = (app) => `portfolio-${app}`;
export const appUrl = (app) => (app === "home" ? `https://${DOMAIN}` : `https://${app}.${DOMAIN}`);
