import "server-only";
import { randomBytes } from "node:crypto";
import type { Sql } from "@p10/core/db.ts";

type M = [kind: "customer" | "reply" | "note", who: "customer" | 0 | 1 | 2, hoursAfter: number, body: string];
type T = {
  subject: string;
  customer: [string, string];
  status: "open" | "pending" | "solved" | "closed";
  priority: "low" | "normal" | "high" | "urgent";
  assignee: 0 | 1 | 2 | null;
  hoursAgo: number;
  tags: string[];
  channel?: "web" | "email";
  thread: M[];
};

// Agent 0 = the demo visitor (Alex Morgan), 1 = Priya Shah, 2 = Diego Ramos.
const TICKETS: T[] = [
  { subject: "Can't log in after password reset", customer: ["Hannah Lee", "hannah@brightlabs.io"], status: "open", priority: "urgent", assignee: null, hoursAgo: 1.5, tags: ["login"], thread: [
    ["customer", "customer", 0, "I reset my password an hour ago and now the sign-in page says my account is locked. Our whole team is blocked."],
  ] },
  { subject: "Invoice shows the wrong company address", customer: ["Marco Bianchi", "marco@verdesrl.it"], status: "open", priority: "normal", assignee: 0, hoursAgo: 5, tags: ["billing"], channel: "email", thread: [
    ["customer", "customer", 0, "Our November invoice still has our old address in Milan. Can you update it to Via Torino 21, Turin and send a corrected copy?"],
    ["note", 1, 0.5, "Billing address was changed in settings on 2 Nov, but invoices are generated from the account profile. Needs a manual fix."],
  ] },
  { subject: "Export to CSV is missing the date column", customer: ["Aisha Khan", "aisha@northpeak.co"], status: "open", priority: "high", assignee: 1, hoursAgo: 9, tags: ["bug", "export"], thread: [
    ["customer", "customer", 0, "When I export the orders report to CSV, the Date column is empty for every row."],
    ["reply", 1, 1, "Thanks Aisha, I can reproduce this. Our developers are looking at it now. I'll update you today."],
    ["customer", "customer", 2, "Thank you! We need it for month-end closing on Friday."],
  ] },
  { subject: "How do I add a second admin?", customer: ["Tom Becker", "tom@beckerbau.de"], status: "pending", priority: "low", assignee: 2, hoursAgo: 20, tags: ["how-to"], thread: [
    ["customer", "customer", 0, "I'd like my colleague to have admin rights as well. Where do I set that?"],
    ["reply", 2, 3, "Hi Tom, go to Settings → Team, click the colleague's name and choose the Admin role. Can you confirm whether that works for you?"],
  ] },
  { subject: "Request: dark mode for the mobile app", customer: ["Lucía Fernández", "lucia@solmedia.es"], status: "open", priority: "low", assignee: null, hoursAgo: 26, tags: ["feature-request"], thread: [
    ["customer", "customer", 0, "Love the product! Any plans for a dark mode in the mobile app? I use it a lot at night."],
  ] },
  { subject: "Charged twice for the annual plan", customer: ["David Okafor", "david@kanoventures.ng"], status: "open", priority: "urgent", assignee: 1, hoursAgo: 3, tags: ["billing", "refund"], thread: [
    ["customer", "customer", 0, "My card was charged twice for the annual plan today (two charges of 480 USD). Please refund one of them."],
    ["note", 1, 0.3, "Confirmed duplicate charge in the payment dashboard. Refund needs finance approval above 300 USD."],
  ] },
  { subject: "API returns 429 too often", customer: ["Kenji Sato", "kenji@tsukidev.jp"], status: "pending", priority: "high", assignee: 2, hoursAgo: 30, tags: ["api"], thread: [
    ["customer", "customer", 0, "We get HTTP 429 after about 40 requests per minute, but the docs say the limit is 120."],
    ["reply", 2, 2, "Hi Kenji, your account is on the Starter plan, which has 60 requests per minute. I've attached the plan comparison. Would an upgrade work for you, or shall I check your traffic pattern?"],
  ] },
  { subject: "Welcome email never arrived", customer: ["Sofia Rossi", "sofia@lumen.studio"], status: "solved", priority: "normal", assignee: 0, hoursAgo: 50, tags: ["email"], thread: [
    ["customer", "customer", 0, "I signed up yesterday but never got the welcome email with the setup link."],
    ["reply", 0, 1.2, "Hi Sofia, it was caught by your company's spam filter. I've resent it and whitelisted our sending domain on your account. You should have it now."],
    ["customer", "customer", 3, "Got it, thanks so much!"],
  ] },
  { subject: "Can we get a data processing agreement?", customer: ["Emma Johansson", "emma@nordicmed.se"], status: "solved", priority: "normal", assignee: 1, hoursAgo: 180, tags: ["legal"], thread: [
    ["customer", "customer", 0, "Our legal team needs a signed DPA before we go live. Can you send one?"],
    ["reply", 1, 4, "Of course. Here is our standard DPA, already signed on our side. Let me know if your legal team needs any changes."],
  ] },
  { subject: "Dashboard loads slowly in the morning", customer: ["Ravi Patel", "ravi@greenleaf.in"], status: "open", priority: "normal", assignee: 2, hoursAgo: 14, tags: ["performance"], thread: [
    ["customer", "customer", 0, "Between 9 and 10 am IST the dashboard takes 15–20 seconds to load. Later it's fine."],
    ["note", 2, 1, "Matches the nightly report job finishing late. Asked the platform team to move the job."],
  ] },
  { subject: "Change the plan from monthly to yearly", customer: ["Olivia Brown", "olivia@harbourcafe.au"], status: "closed", priority: "low", assignee: 0, hoursAgo: 310, tags: ["billing"], thread: [
    ["customer", "customer", 0, "We'd like to switch to yearly billing to get the discount."],
    ["reply", 0, 2, "Done! You're now on yearly billing with 2 months free. The new invoice is in your account."],
  ] },
  { subject: "Integration with Google Calendar stopped syncing", customer: ["Noah Williams", "noah@peakfit.com"], status: "open", priority: "high", assignee: null, hoursAgo: 6, tags: ["integration"], thread: [
    ["customer", "customer", 0, "Bookings are no longer appearing in Google Calendar since yesterday evening."],
  ] },
  { subject: "Typo on the pricing page", customer: ["Chloé Martin", "chloe@atelier-m.fr"], status: "solved", priority: "low", assignee: 2, hoursAgo: 230, tags: ["website"], thread: [
    ["customer", "customer", 0, "Small thing: the pricing page says 'unlimted' instead of 'unlimited'."],
    ["reply", 2, 6, "Good catch, thank you Chloé! It's fixed now."],
  ] },
  { subject: "Date column empty when exporting to CSV", customer: ["Jonas Meyer", "jonas@meyerlogistik.de"], status: "open", priority: "normal", assignee: null, hoursAgo: 4, tags: ["export"], thread: [
    ["customer", "customer", 0, "Every export to CSV has an empty date column. Is this a known bug?"],
  ] },
  { subject: "Google Calendar sync stopped working", customer: ["Mei Lin", "mei@harbourdental.sg"], status: "open", priority: "normal", assignee: null, hoursAgo: 2.5, tags: ["integration"], thread: [
    ["customer", "customer", 0, "New appointments stopped syncing to our Google Calendar this morning."],
  ] },
  { subject: "Account locked after password reset", customer: ["Omar Haddad", "omar@cedarsoft.ae"], status: "solved", priority: "high", assignee: 1, hoursAgo: 120, tags: ["login"], thread: [
    ["customer", "customer", 0, "After resetting my password the account says it is locked."],
    ["reply", 1, 1, "Hi Omar, the lock lifts after 15 minutes. I've unlocked it for you now, please try again."],
    ["customer", "customer", 2, "Works now, thanks."],
  ] },
  { subject: "Need help importing 5,000 contacts", customer: ["Ben Carter", "ben@cartergroup.co.uk"], status: "pending", priority: "normal", assignee: 1, hoursAgo: 44, tags: ["import", "how-to"], thread: [
    ["customer", "customer", 0, "Our import keeps failing at row 1,204. Is there a size limit?"],
    ["reply", 1, 2, "No size limit, but row 1,204 has an email with a space in it. If you fix that row the import will go through. Want me to run it for you?"],
  ] },
];

const MACROS = [
  ["Thanks, looking into it", "Hi {{name}},\n\nThanks for reaching out. I'm looking into this now and will get back to you within a few hours."],
  ["Need more details", "Hi {{name}},\n\nCould you send a screenshot and the exact steps you took? That will help us find the cause quickly."],
  ["Fixed, please confirm", "Hi {{name}},\n\nThis should be fixed now. Could you check and let me know if everything works on your side?"],
  ["Refund processed", "Hi {{name}},\n\nI've processed the refund. It usually shows on your statement within 5–10 business days."],
];


// Knowledge base: published articles that answer the common demo questions, plus one draft.
const ARTICLES: [slug: string, category: string, title: string, published: boolean, views: number, body: string][] = [
  ["unlock-your-account-after-a-password-reset", "Account & sign-in", "Unlock your account after a password reset", true, 412,
    "If you sign in with the old password too many times, your account is locked for 15 minutes to keep it safe.\n\n1. Wait 15 minutes, then sign in with your new password.\n2. Still locked? Use \"Forgot password\" on the sign-in page to get a fresh reset link.\n3. Admins can unlock a teammate right away: Settings → Team → choose the person → Unlock.\n\nIf none of this works, contact support and include the email you sign in with."],
  ["add-a-second-admin", "Account & sign-in", "Add a second admin to your team", true, 268,
    "Any admin can give a teammate admin rights.\n\n1. Go to Settings → Team.\n2. Click the teammate's name.\n3. Choose the Admin role and save.\n\nThe invite button is greyed out when your plan has no free seats. Remove an unused seat or upgrade the plan first."],
  ["change-the-address-on-your-invoices", "Billing", "Change the company address on your invoices", true, 193,
    "Invoices use the address in your account profile, not the one in billing settings.\n\n1. Go to Settings → Company profile.\n2. Update the address and save.\n\nNew invoices use the new address. For an invoice you already received, contact support and we will send a corrected copy."],
  ["switch-from-monthly-to-yearly-billing", "Billing", "Switch from monthly to yearly billing", true, 151,
    "Yearly billing gives you 2 months free.\n\n1. Go to Settings → Plan & billing.\n2. Choose Yearly and confirm.\n\nWe credit the unused part of your current month to the new invoice."],
  ["api-rate-limits-by-plan", "Developers", "API rate limits by plan", true, 377,
    "Each plan has its own request limit per minute:\n\n- Starter: 60 requests per minute\n- Business: 120 requests per minute\n- Enterprise: custom\n\nWhen you go over the limit the API answers with HTTP 429. Wait for the number of seconds in the Retry-After header, then try again."],
  ["import-contacts-from-a-csv-file", "Data", "Import contacts from a CSV file", true, 224,
    "There is no size limit for a CSV import.\n\nIf an import fails at a certain row, check that row:\n- every email is a valid address with no spaces\n- the file is saved as UTF-8\n- the first row holds the column names\n\nFix the row and run the import again. Rows before the failed one are not imported twice."],
  ["welcome-email-did-not-arrive", "Account & sign-in", "The welcome email did not arrive", true, 139,
    "Most missing welcome emails are held by a company spam filter.\n\n1. Check your spam or quarantine folder.\n2. Ask your IT team to allow emails from our sending domain.\n3. Contact support and we will resend the setup link."],
  ["export-reports-to-csv", "Data", "Export reports to CSV", false, 0,
    "Draft — waiting for the date column fix before we publish.\n\nOpen any report, click Export and choose CSV. The file opens in Excel, Numbers and Google Sheets."],
];

export const newToken = () => randomBytes(18).toString("base64url");

export async function seedDemo(tx: Sql, ws: { workspaceId: string; userId: string }) {
  const agents: { id: string; name: string }[] = [{ id: ws.userId, name: "Alex Morgan" }];
  for (const name of ["Priya Shah", "Diego Ramos"]) {
    const [u] = await tx`insert into core_users (app, email, name, is_demo)
      values ('helpdesk', ${`${name.split(" ")[0]!.toLowerCase()}-${randomBytes(4).toString("hex")}@demo.local`}, ${name}, true) returning id`;
    await tx`insert into core_members (workspace_id, user_id, role) values (${ws.workspaceId}, ${u.id}, 'member')`;
    agents.push({ id: u.id as string, name });
  }
  const now = Date.now();
  // Oldest first, so ticket numbers follow creation time.
  const ordered = [...TICKETS].sort((a, b) => b.hoursAgo - a.hoursAgo);
  for (const [i, t] of ordered.entries()) {
    const created = new Date(now - t.hoursAgo * 3600_000);
    const at = (h: number) => new Date(Math.min(now - 60_000, created.getTime() + h * 3600_000));
    const firstReply = t.thread.find((m) => m[0] === "reply");
    const last = t.thread[t.thread.length - 1]!;
    const solvedAt = t.status === "solved" || t.status === "closed" ? at(last[2]) : null;
    const [row] = await tx`insert into hd_tickets
      (workspace_id, number, subject, status, priority, channel, customer_name, customer_email, assignee_id, tags,
       public_token, created_at, updated_at, first_response_at, solved_at)
      values (${ws.workspaceId}, ${1001 + i}, ${t.subject}, ${t.status}, ${t.priority}, ${t.channel ?? "web"},
        ${t.customer[0]}, ${t.customer[1]}, ${t.assignee === null ? null : agents[t.assignee]!.id}, ${t.tags},
        ${newToken()}, ${created}, ${at(last[2])}, ${firstReply ? at(firstReply[2]) : null}, ${solvedAt})
      returning id`;
    for (const [kind, who, h, body] of t.thread) {
      const author = who === "customer" ? { id: null, name: t.customer[0] } : agents[who]!;
      await tx`insert into hd_messages (ticket_id, workspace_id, kind, author_id, author_name, body, created_at)
        values (${row.id}, ${ws.workspaceId}, ${kind}, ${author.id}, ${author.name}, ${body}, ${at(h)})`;
    }
  }
  // Customer ratings on some solved tickets, and one ticket that was re-opened once.
  const RATINGS: [subject: string, rating: number, comment: string][] = [
    ["Welcome email never arrived", 5, "Quick and friendly, thank you!"],
    ["Can we get a data processing agreement?", 4, ""],
    ["Typo on the pricing page", 5, ""],
    ["Change the plan from monthly to yearly", 3, "Took a while to get an answer."],
    ["Account locked after password reset", 5, ""],
  ];
  for (const [subject, rating, comment] of RATINGS) {
    await tx`update hd_tickets set rating = ${rating}, rating_comment = ${comment}, rated_at = least(now(), solved_at + interval '2 hours')
      where workspace_id = ${ws.workspaceId} and subject = ${subject}`;
  }
  await tx`update hd_tickets set reopened_count = 1 where workspace_id = ${ws.workspaceId} and subject = 'Typo on the pricing page'`;
  // One profile per customer, with company and team notes for a few.
  const PROFILE: Record<string, [string, string]> = {
    "hannah@brightlabs.io": ["Brightlabs", "Admin of a 40-seat Business plan. Prefers short, step-by-step answers."],
    "david@kanoventures.ng": ["Kano Ventures", "Annual plan since 2025. Finance contact for refunds: finance@kanoventures.ng"],
    "aisha@northpeak.co": ["Northpeak", ""],
  };
  for (const t of [...TICKETS].sort((a, b) => b.hoursAgo - a.hoursAgo)) {
    const [company, notes] = PROFILE[t.customer[1]] ?? ["", ""];
    await tx`insert into hd_customers (workspace_id, email, name, company, notes, created_at)
      values (${ws.workspaceId}, ${t.customer[1].toLowerCase()}, ${t.customer[0]}, ${company}, ${notes}, ${new Date(now - t.hoursAgo * 3600_000)})
      on conflict (workspace_id, email) do nothing`;
  }
  for (const [slug, category, title, published, views, body] of ARTICLES) {
    await tx`insert into hd_articles (workspace_id, slug, title, category, body, published, views, helpful_yes, helpful_no, author_name, created_at, updated_at)
      values (${ws.workspaceId}, ${slug}, ${title}, ${category}, ${body}, ${published}, ${views},
        ${Math.round(views * 0.18)}, ${Math.round(views * 0.03)}, ${"Priya Shah"}, ${new Date(now - 40 * 86_400_000)}, ${new Date(now - views * 3_600_000)})`;
  }
  for (const [title, body] of MACROS) {
    await tx`insert into hd_replies (workspace_id, title, body) values (${ws.workspaceId}, ${title}, ${body})`;
  }
}
