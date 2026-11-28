/**
 * README content that is not in products.ts or case-studies.ts: security notes, known limits,
 * roadmap and changelog per app. Written from the code and the build log (docs/MASTER-PLAN-AUDIT.md).
 * Flagship apps take security and roadmap from their case study; only limits and changelog live here.
 * Numbers (tables, pages, tests) are never typed here: scripts/readmes.mjs reads them from lib/facts.json.
 */

export type ReadmeNotes = {
  /** Extra security points (flagships also show their case-study list). */
  security?: string[];
  /** What the app does not do yet, said plainly. */
  limits: string[];
  /** Next steps (flagships use their case study's "future" list when this is empty). */
  roadmap?: string[];
  /** Newest first. */
  changelog: { version: string; date: string; text: string }[];
  /** Extra environment variables this app reads, beyond the shared ones. */
  env?: { name: string; text: string }[];
};

/** Security that every app gets from packages/core. */
export const SHARED_SECURITY = [
  "Passwords hashed with scrypt; session tokens are random and stored only as SHA-256 hashes.",
  "Every server action checks the session again on the server, and every query is scoped to the signed-in workspace.",
  "Sign-up, sign-in, failed sign-in, sign-out, data export and account deletion are written to an audit log without personal details.",
  "Account page: download my data as JSON (secrets hidden) and delete my account (type DELETE to confirm). Demo accounts are protected.",
  "“Try demo” creates a private sample workspace that is deleted after 24 hours.",
  "Sign-in is paused after 8 attempts per email (40 per network) in 15 minutes; sign-up, reset and invite requests are limited too.",
  "Optional two-step sign-in with any authenticator app (RFC 6238 codes); the session starts only after the code.",
  "Teams: invite links (7 days, single use) with roles owner / admin / member / viewer; viewers are refused on the server for every change; the last owner cannot be removed.",
  "Forgot password: one-hour single-use link, the same answer for unknown emails, and every old session ends after a reset.",
  "Pages send a Content-Security-Policy (own scripts, styles and images only; no plugins; frames only from the same site) and HSTS in production.",
  "/api/health reports app and database status for uptime checks; every uncaught server error becomes one structured JSON log line without secrets.",
  "Optional Claude calls wrap user text in tags and treat it as data; spending is capped at 20 calls per workspace per hour and 300 per server per day.",
];

export const SHARED_LIMITS = [
  "No email is sent by any app yet: messages are drafted or queued and a person sends them. Invite and reset links are shown on screen to copy until email is connected (reset links only outside production).",
  "Rate limits for public forms are kept in memory per server instance, so they reset when the server restarts.",
];

const V1 = (text: string) => ({ version: "1.0", date: "2026-11", text });

export const readmeNotes: Record<string, ReadmeNotes> = {
  docudesk: {
    limits: [
      "Scanned PDFs (images of text) cannot be searched: there is no OCR.",
      "Uploads are not scanned for malware; file types are checked from their bytes and scripts are refused.",
      "Search is keyword search (PostgreSQL full text), not semantic search.",
      "The built-in summary can keep a PDF heading that shares a line with the text below it.",
      "Very long versions are compared only up to a size cap; the page says when that happens.",
    ],
    changelog: [
      { version: "1.5", date: "2026-11-26", text: "Browse by category; save a detected fact as a custom field; trash keeps documents 7, 30, 90 or 365 days (owners and admins choose); folders that only owners and admins can see, enforced on list, search, open, download, Ask and export." },
      { version: "1.4", date: "2026-11-24", text: "Compare page (versions or documents), custom “Key: value” fields, share links for 1/7/30 days with view counts and turn-off, own .docx reader, CSV export with formula guard." },
      { version: "1.3", date: "2026-11-24", text: "Insights panel: summary, document type and key facts with pages; AI facts checked against the text and marked “Unverified” otherwise." },
      { version: "1.2", date: "2026-11-24", text: "Versions with restore-as-new-version; SHA-256 duplicate upload refused." },
      { version: "1.1", date: "2026-11-24", text: "Trash with 30-day restore, archive, personal favourites and recently viewed." },
      V1("Upload, page-by-page full-text search, questions answered with page citations, demo workspace."),
    ],
  },
  helpdesk: {
    limits: [
      "Tickets cannot arrive by email yet: customers use the public form or help centre.",
      "Replies are not emailed to customers until an email service is connected.",
      "Escalation runs when the team opens the app (at most once a minute), not on a background schedule.",
      "Reply targets count clock hours, not business hours.",
    ],
    changelog: [
      { version: "1.5", date: "2026-11-26", text: "Category stored on every ticket (read from the text, changeable) with category and tag filters; Settings page: reply-time targets per priority, auto-assign rules by category (with a note and a notification), ticket templates on New ticket." },
      { version: "1.4", date: "2026-11-24", text: "Ticket insights (summary, category, priority advice with reason, similar tickets, repeated questions), escalation with notifications, 1–5 ratings and quality overview." },
      { version: "1.3", date: "2026-11-24", text: "Knowledge base and public help centre with search, helpful votes and live article suggestions on the contact form." },
      { version: "1.2", date: "2026-11-24", text: "Customer profiles with history and average first reply; attachments on replies, notes and the public form." },
      { version: "1.1", date: "2026-11-24", text: "Reply drafts the agent reviews (built-in, or Claude with a key)." },
      V1("Shared inbox with status, owner and priority, internal notes, saved replies, public contact form."),
    ],
  },
  teamboard: {
    limits: [
      "No workload view across projects and no time tracking yet.",
      "Mention notifications are in-app only.",
      "Repeating tasks create the next copy when the current one is finished, not on a timer.",
    ],
    changelog: [
      { version: "1.5", date: "2026-11-26", text: "Project goals with progress and risk; cycles (sprints) with pace and a board filter; automation rules when a task moves to a column (assign, priority, label); Dashboard by role with workload, rebalance suggestions, team activity over 8 weeks, goals at risk and current cycles." },
      { version: "1.4", date: "2026-11-24", text: "Project report: health score with factors, deadline risks with reasons, weekly progress; tasks drafted from one sentence." },
      { version: "1.3", date: "2026-11-24", text: "@mentions with notifications, attachments, project templates, repeating tasks." },
      { version: "1.2", date: "2026-11-24", text: "List, calendar and timeline views (view kept in the URL)." },
      { version: "1.1", date: "2026-11-24", text: "My Next Best Action with reasons, dependencies with cycle check, blocked flags, milestones with health." },
      V1("Projects as drag-and-drop boards with tasks, checklists, comments and labels."),
    ],
  },
  outreachos: {
    limits: [
      "Nothing is fetched from the web: job posts are pasted, imported from CSV or from feed files you provide.",
      "Eligibility is read from the text of the post; an unclear post says “not stated” and your own check overrides it.",
      "The app never sends messages or applies to jobs; you copy approved drafts yourself.",
      "Salaries are shown as written; they are not converted between currencies.",
    ],
    changelog: [
      { version: "1.7", date: "2026-11-26", text: "Filters for years asked, salary (per currency, never converted), location, role and posting date, with a stale flag; company records with a verification note; a daily application limit; response rates by source and work type; resume and reply drafts with the same approval (placeholders must be filled first); interview rounds; timed mock-interview practice; offer hours shown in your time zone." },
      { version: "1.6", date: "2026-11-24", text: "Sources with your own terms check, RSS/Atom feed import, listing warning signs with quoted evidence." },
      { version: "1.5", date: "2026-11-24", text: "Cover-letter and message drafts with a claims check and approval, reply sorting, interview prep, offer comparison." },
      { version: "1.4", date: "2026-11-24", text: "Pipeline board with stage history, follow-up reminders and contacts." },
      { version: "1.3", date: "2026-11-24", text: "Explained match score: required vs nice-to-have skills, your level, project proof, years gap." },
      { version: "1.2", date: "2026-11-24", text: "Eligibility for India with the evidence sentence, IST working-hours overlap, contract and visa signals." },
      { version: "1.0", date: "2026-11-24", text: "Profile with skills and evidence, jobs by paste or CSV with duplicate check." },
    ],
  },
  clientspace: {
    security: [
      "Clients use a random portal link instead of an account; links can expire after 7, 30 or 90 days and be replaced.",
      "Portal files are served only through the link they belong to; uploaded files are checked by their bytes.",
      "A client sees only their own space: every portal query is scoped to the client behind the token.",
    ],
    limits: [
      "Approval reminders are drafted for you to send (mailto + “I sent it”); nothing is emailed automatically.",
      "One portal link per client, not one per person at the client.",
      "The expired-link page is not covered by the browser tests yet.",
    ],
    roadmap: ["Email delivery for reminders once an email service is set up", "Several contacts per client with their own links", "Client comments on milestones"],
    changelog: [
      { version: "1.2", date: "2026-11-26", text: "Several projects per client (start from a Website, Branding or Marketing kit); a setup checklist for each new client with a welcome note to send; a welcome card on the portal; restricted clients only chosen teammates see; view-only portals; your agency name, colour and logo on every portal; search for approvals, projects and files." },
      { version: "1.1", date: "2026-11-24", text: "Client progress hub: milestones, file requests from templates, client task list, link expiry, approval reminders, activity summary." },
      V1("Client spaces with files, approvals and comments shared through a portal link."),
    ],
  },
  bookflow: {
    security: [
      "Customers change or cancel only through a random booking link, and only inside the cancellation window.",
      "The public booking form is rate limited; slots are checked again on the server when booking.",
    ],
    limits: [
      "Confirmation and reminder messages wait in an outbox until email is set up; the page says so.",
      "No online payments or deposits.",
      "No two-way calendar sync; each booking offers a calendar (.ics) file.",
    ],
    roadmap: ["Send outbox messages by email", "Deposits for no-show protection", "Calendar sync for staff"],
    env: [{ name: "P10_URL_BOOKFLOW", text: "Public address used in booking links inside messages (default http://localhost:9805)." }],
    changelog: [
      { version: "1.3", date: "2026-11-26", text: "Your own questions on the booking form (per service, required or optional), rooms and equipment that bookings share, the soonest free times, close alternatives when a time was just taken, closest times when moving a booking, and a list of regulars due to rebook with a note to send." },
      { version: "1.2", date: "2026-11-24", text: "Messages outbox, waitlist for full days (told when a slot frees up), today summary and suggestions." },
      { version: "1.1", date: "2026-11-24", text: "Staff with their own hours, least-busy assignment, reschedule link, cancellation window, no-shows, group sessions, customer profiles." },
      V1("Public booking page with services, opening hours and free times in the customer's time zone."),
    ],
  },
  stockpilot: {
    security: [
      "Stock changes run in transactions with row locks, so two orders cannot sell the same last item.",
      "CSV export guards against spreadsheet formulas in cell values.",
    ],
    limits: [
      "Sales speed is the last 30 days; seasonal patterns are not modelled.",
      "Camera scanning needs a browser with BarcodeDetector (for example Chrome on Android); elsewhere use a USB/Bluetooth scanner or type the code.",
      "Demand trend compares 4-week blocks; seasonality is not modelled, and purchase orders are not sent to suppliers.",
    ],
    roadmap: ["Scan barcodes inside counts and receiving", "Seasonality in reorder planning", "Send purchase orders as PDF"],
    changelog: [
      { version: "1.3", date: "2026-11-27", text: "Variants (size/colour, own SKU and stock, grouped under a product), barcodes with check-digit validation, scan/lookup by scanner or camera, 12-week demand trend screen." },
      { version: "1.2", date: "2026-11-24", text: "Batches and expiry (first-expiring first out), blind stock counts, unusual-change alerts, supplier on-time share." },
      { version: "1.1", date: "2026-11-24", text: "Locations and transfers, customer returns, reorder planning with order-by dates and reasons." },
      V1("Products, suppliers, purchase orders, sales orders and stock movements."),
    ],
  },
  dataclean: {
    security: [
      "Every change is previewed (cells before and after, rows to remove) before it is applied.",
      "Exports guard against spreadsheet formulas; CSV and XLSX are read by the app's own parsers.",
    ],
    limits: [
      "Files up to 24 MB and 100,000 rows go up in 1 MB parts, but are then processed whole in the database as JSON, so bigger files are not a fit.",
      "Only the first sheet of an Excel file is read.",
      "Plain-English requests understand a fixed set of instructions; others are answered by Claude when a key is set.",
    ],
    roadmap: ["Process large files in streams, not whole", "Choose the sheet in Excel files", "Scheduled cleaning of a dropped file"],
    changelog: [
      { version: "1.2", date: "2026-11-27", text: "Manual column mapping (with suggested matches), filter by column and value, timestamped processing history with restore, compare two uploads' columns, uploads up to 24 MB in parts." },
      { version: "1.1", date: "2026-11-24", text: "Safe cleaning preview, data quality score, processing report, saved recipes reused on new files with column check." },
      V1("Upload CSV or Excel, recommended fixes, step history, clean export."),
    ],
  },
  invoiceflow: {
    security: [
      "Clients open invoices and estimates through a random link; money is stored in whole cents.",
      "Numbers are unique per workspace and document type (invoice, estimate, credit note).",
    ],
    limits: [
      "No card payments: payments are recorded by hand.",
      "Reminders are drafted for a person to send; the app never emails clients.",
      "Each client and invoice can have its own currency, but amounts are never converted: totals across currencies are shown side by side, and the overview headline is in the business currency.",
      "Bills are read from PDFs with a text layer or text files; photos and scanned PDFs are not read, and expenses stay in the business currency.",
    ],
    roadmap: ["Online payment links", "Email delivery of invoices and reminders", "Tax reports per period"],
    changelog: [
      { version: "1.5", date: "2026-11-27", text: "Read a bill: a supplier's invoice (PDF with text, or .txt) fills the expense form with vendor, date, number, total and tax for a person to check; Claude reads it when a key is set, the built-in reader otherwise." },
      { version: "1.4", date: "2026-11-27", text: "Bank matching (import a statement CSV, match recorded payments or record from a line, ignore, undo), date-range reports with invoice and outstanding summaries, CSV downloads." },
      { version: "1.3", date: "2026-11-27", text: "Currency per client and invoice (never converted), invoice templates, one payment split across several invoices (oldest due first, editable, must add up)." },
      { version: "1.2", date: "2026-11-24", text: "Estimates the client accepts online, credit notes, recurring invoices, expense category suggestions." },
      { version: "1.1", date: "2026-11-24", text: "Invoice-to-payment tracker, reminder queue with drafts, payment risk with reasons, client history, activity log." },
      V1("Invoices with lines and tax, client link, PDF export, payments and expenses."),
    ],
  },
  bugboard: {
    security: [
      "Screenshots are checked by their bytes and served only to the team.",
      "The public report form is rate limited and creates bugs only in its own project.",
      "Claude triage can only link bugs from the candidate list it is given.",
    ],
    limits: [
      "No links to Git commits or pull requests yet.",
      "Screenshot mark-up supports boxes and arrows, not text.",
      "Console and network evidence is pasted by the reporter (no script records it on their site); obvious secrets are removed, but people should still avoid pasting private data.",
    ],
    roadmap: ["Link fixes to commits", "Text labels in screenshot mark-up", "Email the reporter when a bug is fixed", "Optional snippet that attaches console errors automatically"],
    changelog: [
      { version: "1.3", date: "2026-11-27", text: "Page URL, pasted console/network evidence with secrets removed, reproduction templates, a copyable developer handoff, suggested severity and labels with reasons, troubleshooting hints." },
      { version: "1.2", date: "2026-11-24", text: "Screenshot mark-up before upload, report check with one-click questions to the reporter." },
      { version: "1.1", date: "2026-11-24", text: "Severity, labels, releases with found-in / fixed-in and release notes, automatic regression flag." },
      V1("Projects with numbered bugs, screenshots, fix-then-verify flow, duplicates, public report link, AI triage."),
    ],
  },
  formforge: {
    security: [
      "The server applies the same show-if rules as the form, so hidden questions cannot be filled in.",
      "Webhooks are signed with HMAC; private and local addresses are refused in production.",
      "Uploaded files are checked by their bytes; forms can be embedded only on /f/* pages.",
      "Old answers and their files are deleted after the retention period you choose.",
    ],
    limits: [
      "The public submit limit is 10 answers per 10 minutes per address.",
      "Notification emails are queued, not sent, until email is set up.",
      "Failed webhooks are logged but not retried automatically.",
      "Answer formats are fixed presets (digits, phone, web address, postcodes…), not custom patterns, so no pattern can slow the server down.",
    ],
    roadmap: ["Retry failed webhooks", "Send notification emails", "Payments on forms"],
    changelog: [
      { version: "1.5", date: "2026-11-27", text: "Routing rules for new answers (assign, tag, ask for approval), a status pipeline per response with approvals by the assigned person or a manager, tags and a history on every response." },
      { version: "1.4", date: "2026-11-27", text: "Drag-and-drop question order, length and answer-format rules, reusable question groups, private forms (password or signed-in members), checked again when answers are sent." },
      { version: "1.3", date: "2026-11-24", text: "Forms drafted from one sentence, wording suggestions per question." },
      { version: "1.2", date: "2026-11-24", text: "File questions, signed webhooks, notification outbox, data retention." },
      { version: "1.1", date: "2026-11-24", text: "Show-if rules on questions and pages, multi-step public forms." },
      V1("Form builder with live preview, 9 question types, answers with charts and CSV, embed, AI answer summaries."),
    ],
  },
};
