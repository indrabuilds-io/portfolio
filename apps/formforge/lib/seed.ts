import "server-only";
import { randomBytes } from "node:crypto";
import type { Sql } from "@p10/core/db.ts";
import type { Answers } from "./fields.ts";
import { TEMPLATES } from "./templates.ts";

export const newToken = () => randomBytes(18).toString("base64url");

/** Small repeatable random numbers, so every demo looks the same. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const FIRST = ["Ana", "Ben", "Chloe", "Dev", "Elif", "Farah", "Goran", "Hana", "Ivan", "Jade", "Kofi", "Lina", "Mateo", "Nia", "Omar", "Priya", "Quinn", "Rosa", "Sam", "Tomás"];
const LAST = ["Silva", "Kim", "Martin", "Patel", "Yilmaz", "Haddad", "Novak", "Sato", "Petrov", "Lee", "Mensah", "Berg", "Rossi", "Okafor", "Aziz", "Shah"];
const IMPROVE = [
  "Delivery updates could be clearer, I didn't know when it would arrive.",
  "The app logs me out too often.",
  "More sizes in stock, please!",
  "Checkout was a bit slow on my phone.",
  "Honestly nothing, keep going.",
  "Return labels should be in the box.",
  "A dark mode in the app would be great.",
];
const QUESTIONS = ["How do you handle code review with 3 people?", "Do you use feature flags?", "What's your release cadence?", "How do you keep tests fast?"];

export async function seedDemo(tx: Sql, ws: { workspaceId: string; userId: string }) {
  const r = rng(42);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]!;
  const now = Date.now();

  async function form(key: string, status: string, views: number, createdDays: number, make: (i: number) => Answers, count: number, spreadDays: number, endDaysAgo = 0) {
    const t = TEMPLATES.find((x) => x.key === key)!;
    const [row] = await tx`insert into ff_forms (workspace_id, title, description, thank_you, status, token, fields, views, next_number, created_at, updated_at)
      values (${ws.workspaceId}, ${t.title}, ${t.description}, ${t.thankYou}, ${status}, ${newToken()}, ${tx.json(t.fields as never)},
        ${views}, ${count + 1}, ${new Date(now - createdDays * 86400_000)}, ${new Date(now - 2 * 3600_000)}) returning id`;
    // More answers in recent days, like a form that is being shared.
    const times = Array.from({ length: count }, () => now - endDaysAgo * 86400_000 - Math.pow(r(), 1.6) * spreadDays * 86400_000 - 600_000).sort((a, b) => a - b);
    for (const [i, at] of times.entries()) {
      await tx`insert into ff_submissions (workspace_id, form_id, number, answers, created_at)
        values (${ws.workspaceId}, ${row.id}, ${i + 1}, ${tx.json(make(i) as never)}, ${new Date(at)})`;
    }
  }

  await form("feedback", "published", 412, 20, () => {
    const stars = Math.min(5, Math.max(1, Math.round(3.3 + r() * 2.2 - (r() < 0.12 ? 2 : 0))));
    const a: Answers = {
      rating: stars,
      area: pick(["Online shop", "Online shop", "Mobile app", "Mobile app", "Support chat", "In-store pickup"]),
      recommend: stars >= 4 || r() < 0.2 ? "Yes" : "No",
    };
    const liked = ["Fast delivery", "Prices", "Product quality", "Friendly support", "Easy returns"].filter((_, i) => r() < [0.62, 0.35, 0.55, 0.3, 0.18][i]!);
    if (liked.length) a.liked = liked;
    if (r() < 0.55) a.improve = pick(IMPROVE);
    if (r() < 0.4) a.email = `${pick(FIRST).toLowerCase()}.${pick(LAST).toLowerCase()}@example.com`;
    return a;
  }, 86, 14);

  await form("webinar", "published", 230, 9, () => {
    const first = pick(FIRST);
    const last = pick(LAST);
    const a: Answers = {
      name: `${first} ${last}`,
      email: `${first.toLowerCase()}@${pick(["acme.io", "northwind.dev", "globex.com", "initech.co"])}`,
      role: pick(["Engineer", "Engineer", "Engineer", "Designer", "Product manager", "Founder", "Other"]),
      session: r() < 0.62 ? "Tuesday 10:00 UTC" : "Thursday 17:00 UTC",
    };
    if (r() < 0.8) a.team = Math.round(2 + Math.pow(r(), 2) * 60);
    if (r() < 0.3) a.question = pick(QUESTIONS);
    return a;
  }, 47, 8);

  await form("rsvp", "closed", 31, 30, (i) => {
    const coming = r() < 0.8 ? "Yes" : "No";
    const a: Answers = { name: `${FIRST[i % FIRST.length]} ${pick(LAST)}`, coming };
    if (coming === "Yes") {
      a.arrive = r() < 0.7 ? "2027-03-12" : "2027-03-11";
      a.diet = r() < 0.6 ? ["None"] : [pick(["Vegetarian", "Vegan", "Gluten-free", "No pork"])];
    }
    return a;
  }, 18, 20, 8); // closed a week ago

  // The adaptive form: every saved answer follows its rules (no hotel nights for online guests, and so on).
  await form("event", "published", 96, 6, () => {
    const first = pick(FIRST);
    const last = pick(LAST);
    const attending = r() < 0.5 ? "In person" : r() < 0.75 ? "Online" : "Can't make it";
    const a: Answers = { name: `${first} ${last}`, email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`, attending };
    if (attending === "In person") {
      const diet = ["Vegetarian", "Vegan", "Gluten-free"].filter(() => r() < 0.2);
      a.diet = diet.length ? diet : ["None"];
      a.hotel = r() < 0.55 ? "Yes" : "No";
      if (a.hotel === "Yes") a.nights = 1 + Math.floor(r() * 3);
    } else {
      if (attending === "Can't make it") a.reason = pick(["Date doesn't work", "Date doesn't work", "Too far", "Not my topic", "Other"]);
      a.recording = r() < 0.8 ? "Yes" : "No";
    }
    if (r() < 0.25) a.topics = pick(["Pricing for small teams", "How you test releases", "Accessibility work", "Roadmap for the API"]);
    return a;
  }, 34, 6);

  // A form with a file question (no answers yet), and an old survey whose answers are all over a month old.
  await form("job", "published", 12, 3, () => ({}), 0, 1);
  const old = TEMPLATES.find((x) => x.key === "contact")!;
  const [os] = await tx`insert into ff_forms (workspace_id, title, description, thank_you, status, token, fields, next_number, created_at, updated_at)
    values (${ws.workspaceId}, 'Spring survey 2026', 'Closed survey from the spring.', ${old.thankYou}, 'closed', ${newToken()}, ${tx.json(old.fields as never)}, 13,
      ${new Date(now - 90 * 86400_000)}, ${new Date(now - 40 * 86400_000)}) returning id`;
  for (let i = 1; i <= 12; i++) {
    await tx`insert into ff_submissions (workspace_id, form_id, number, answers, created_at)
      values (${ws.workspaceId}, ${os!.id}, ${i}, ${tx.json({ name: `${pick(FIRST)} ${pick(LAST)}`, email: "someone@example.com", message: "Looking forward to the summer range." } as never)},
        ${new Date(now - (40 + i * 3) * 86400_000)})`;
  }

  const contact = TEMPLATES.find((x) => x.key === "contact")!;
  await tx`insert into ff_forms (workspace_id, title, description, thank_you, status, token, fields)
    values (${ws.workspaceId}, ${contact.title}, ${contact.description}, ${contact.thankYou}, 'draft', ${newToken()}, ${tx.json(contact.fields as never)})`;

  // G14a: a reusable group the builder can insert into any form (with an answer format and a length rule).
  await tx`insert into ff_groups (workspace_id, name, fields) values (${ws.workspaceId}, 'Contact details', ${tx.json([
    { id: "g_name", type: "short", label: "Full name", help: "", required: true, options: [], minLength: 2 },
    { id: "g_email", type: "email", label: "Email", help: "", required: true, options: [] },
    { id: "g_phone", type: "short", label: "Phone", help: "So we can call if something is unclear", required: false, options: [], pattern: "phone" },
  ] as never)})`;

  // G14b: a routing rule on the feedback form (unhappy customers go to the demo user with a tag), applied to the
  // answers already there, and a small approval queue on the event sign-ups.
  const [fb] = await tx`select id from ff_forms where workspace_id = ${ws.workspaceId} and title = 'Customer feedback'`;
  if (fb) {
    await tx`insert into ff_routes (workspace_id, form_id, position, rule)
      values (${ws.workspaceId}, ${fb.id}, 0, ${tx.json({ when: { field: "rating", op: "lte", value: "2" }, assignTo: ws.userId, tag: "unhappy", approval: false } as never)})`;
    const low = await tx`update ff_submissions set tags = '{unhappy}', assignee_id = ${ws.userId}
      where form_id = ${fb.id} and (answers->>'rating')::int <= 2 returning id`;
    for (const s of low) {
      await tx`insert into ff_response_events (workspace_id, submission_id, actor, kind, body) values (${ws.workspaceId}, ${s.id}, 'Routing rules', 'routed', '1 rule matched · tags: unhappy · assigned to Alex Morgan')`;
    }
  }
  const [job] = await tx`select id from ff_forms where workspace_id = ${ws.workspaceId} and title = 'Product day sign-up'`;
  if (job) {
    const apps = await tx`select id, number from ff_submissions where form_id = ${job.id} order by number desc limit 4`;
    const plan: [string, string, string][] = [["in_review", "", "New → Needs approval"], ["in_review", "", "New → Needs approval"],
      ["approved", "vip", "Needs approval → Approved: long-time customer"], ["rejected", "", "Needs approval → Rejected: the morning session is full"]];
    for (const [i, a] of apps.entries()) {
      const [status, tag, body] = plan[i]!;
      await tx`update ff_submissions set status = ${status}, assignee_id = ${ws.userId}, tags = ${tag ? [tag] : []} where id = ${a.id}`;
      await tx`insert into ff_response_events (workspace_id, submission_id, actor, kind, body) values (${ws.workspaceId}, ${a.id}, 'Alex Morgan', 'status', ${body})`;
    }
  }
}
