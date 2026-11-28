import "server-only";
import { randomBytes } from "node:crypto";
import type { Sql } from "@p10/core/db.ts";
import { storage } from "@p10/core/storage.ts";
import type { Priority, Resolution, Status } from "./flow.ts";
import { mockupPng } from "./minipng.ts";

const newToken = () => randomBytes(18).toString("base64url");

type SeedFile = { key: string; name: string; mime: string; make: () => Uint8Array };
const FILES: Record<string, SeedFile> = {
  checkout: { key: "seed/checkout-button.png", name: "checkout-button-cut-off.png", mime: "image/png", make: () => mockupPng("#2563eb", 2, { x: 520, y: 330, r: 70 }) },
  pricing: { key: "seed/pricing-overlap.png", name: "pricing-overlap.png", mime: "image/png", make: () => mockupPng("#2563eb", 3, { x: 200, y: 95, r: 56 }) },
  login: { key: "seed/login-loop.png", name: "login-redirect.png", mime: "image/png", make: () => mockupPng("#7c3aed", 0, { x: 100, y: 195, r: 48 }) },
  dark: { key: "seed/dark-mode.png", name: "dark-mode-text.png", mime: "image/png", make: () => mockupPng("#7c3aed", 2, { x: 440, y: 150, r: 64 }) },
  avatar: { key: "seed/avatar.png", name: "avatar-upload.png", mime: "image/png", make: () => mockupPng("#0f766e", 1, { x: 560, y: 22, r: 36 }) },
  log: {
    key: "seed/api-500.log",
    name: "api-500.log",
    mime: "text/plain",
    make: () =>
      new TextEncoder().encode(
        "2026-11-23T09:14:02Z POST /v1/orders 500 812ms\nTypeError: Cannot read properties of undefined (reading 'currency')\n    at priceOrder (orders.ts:88)\n    at handler (orders.ts:41)\n",
      ),
  },
};

const g = globalThis as unknown as { __bbSeed?: Promise<Record<string, number>> };
/** Writes the demo screenshots once per process; every demo workspace points at the same files. */
function prepareFiles() {
  g.__bbSeed ??= (async () => {
    const store = storage("bugboard");
    const sizes: Record<string, number> = {};
    for (const [k, f] of Object.entries(FILES)) {
      const bytes = f.make();
      if (!(await store.get(f.key))) await store.put(f.key, bytes, f.mime);
      sizes[k] = bytes.byteLength;
    }
    return sizes;
  })().catch((e) => {
    g.__bbSeed = undefined;
    throw e;
  });
  return g.__bbSeed;
}

type Log = [hoursAgo: number, actor: number | string, kind: "comment" | "status" | "assign" | "priority" | "file" | "regression", body: string];
type SeedBug = {
  p: "WEB" | "MOB" | "API"; title: string; priority: Priority; status: Status; resolution?: Resolution; assignee: number | null;
  reporter: string; email?: string; form?: boolean; h: number; closedH?: number; description: string; steps?: string;
  expected?: string; actual?: string; env?: string; files?: string[]; log?: Log[];
  sev?: "blocker" | "major" | "minor" | "trivial"; labels?: string[]; found?: string; fixed?: string; regression?: boolean;
};

// Releases: [project, version, released days ago (null = upcoming)]
const RELEASES: [string, string, number | null][] = [
  ["WEB", "2.4.0", 10], ["WEB", "2.5.0", null],
  ["MOB", "3.1.4", 12], ["MOB", "3.2.0", 3], ["MOB", "3.2.1", null],
  ["API", "1.8.2", 20], ["API", "1.9.0", null],
];

// Team: 0 = you (Alex Morgan), 1 = Priya Shah, 2 = Diego Ramos, 3 = Mei Chen
const BUGS: SeedBug[] = [
  { p: "WEB", title: "Checkout button is cut off on small phones", sev: "blocker", labels: ["checkout", "mobile-layout"], found: "2.4.0",  priority: "critical", status: "in_progress", assignee: 1,
    reporter: "Lena Fischer", email: "lena@example.com", form: true, h: 20,
    description: "On my phone the Pay now button is half hidden behind the cookie banner. I could not finish my order.",
    steps: "1. Open the shop on an iPhone SE\n2. Add any item to the cart\n3. Go to checkout",
    expected: "The Pay now button is fully visible.", actual: "The button is cut off and cannot be tapped.",
    env: "Safari 18 · iOS 18.1 · 375×667", files: ["checkout"],
    log: [[18, 0, "assign", "assigned it to Priya Shah"], [17, 1, "status", "started work"],
      [16, 1, "comment", "Reproduced. The cookie banner is position: fixed and covers the sticky footer. Moving the footer above it."]] },
  { p: "API", title: "POST /v1/orders returns 500 when currency is missing", sev: "blocker", labels: ["orders"], found: "1.8.2", fixed: "1.9.0",  priority: "critical", status: "fixed", assignee: 2,
    reporter: "Alex Morgan", h: 30,
    description: "Orders created by the old mobile app have no currency field and the API crashes instead of using the store default.",
    steps: "Send POST /v1/orders without a currency field.", expected: "201 Created with the store currency.", actual: "500 Internal Server Error.",
    env: "API v1.8.2 · production", files: ["log"],
    log: [[29, 0, "assign", "assigned it to Diego Ramos"], [28, 2, "status", "started work"],
      [8, 2, "comment", "Fixed: missing currency now falls back to the store default, plus a test for it. Deployed to staging."],
      [8, 2, "status", "marked it as fixed — waiting for a check"]] },
  { p: "WEB", title: "Pricing page headline overlaps the plan cards", sev: "minor", labels: ["layout"], found: "2.4.0",  priority: "high", status: "new", assignee: null,
    reporter: "Sam Okafor", email: "sam@example.com", form: true, h: 5,
    description: "Between 900 and 1000 px wide the big headline runs into the plan cards.",
    steps: "Open /pricing and make the window about 950 px wide.", env: "Chrome 131 · Windows 11 · 950×800", files: ["pricing"] },
  { p: "MOB", title: "Login sends me back to the login screen", sev: "blocker", labels: ["auth"], found: "3.2.0", regression: true,  priority: "high", status: "in_progress", assignee: 0,
    reporter: "Mei Chen", h: 44,
    description: "After entering the right password the app flashes the home screen and goes back to login.",
    steps: "1. Install 3.2.0\n2. Sign in with email\n3. Watch it bounce back", expected: "Stay signed in.", actual: "Back to the login screen.",
    env: "Android 15 · Pixel 8 · app 3.2.0", files: ["login"],
    log: [[40, 0, "status", "started work"], [38, 0, "comment", "The refresh token is saved after the redirect. On slow phones the home screen loads first and finds no token."],
      [37, 0, "regression", "flagged it as a regression: sign-in worked in MOB 3.1.4"]] },
  { p: "MOB", title: "Dark mode: settings text is unreadable", sev: "minor", labels: ["dark-mode", "accessibility"], found: "3.2.0",  priority: "medium", status: "new", assignee: 3,
    reporter: "Diego Ramos", h: 26,
    description: "Grey text on the dark grey settings screen is almost invisible.", env: "iOS 18 · dark mode · app 3.2.0", files: ["dark"],
    log: [[25, 0, "assign", "assigned it to Mei Chen"]] },
  { p: "WEB", title: "Profile picture upload fails for large photos", sev: "major", labels: ["uploads"], found: "2.4.0", fixed: "2.5.0",  priority: "medium", status: "fixed", assignee: 1,
    reporter: "Ravi Kumar", email: "ravi@example.com", form: true, h: 70,
    description: "Uploading a 6 MB photo shows a spinner forever.", steps: "Settings → Profile → upload a photo bigger than 5 MB.",
    expected: "Either upload it or say it is too big.", actual: "Spinner never stops.", env: "Firefox 133 · macOS 15", files: ["avatar"],
    log: [[66, 0, "assign", "assigned it to Priya Shah"], [60, 1, "status", "started work"],
      [12, 1, "comment", "Photos are now resized in the browser before upload, and files over 10 MB show a clear message."],
      [12, 1, "status", "marked it as fixed — waiting for a check"]] },
  { p: "API", title: "Rate limit headers are missing on 429 responses", sev: "minor", labels: ["headers"], found: "1.8.2",  priority: "low", status: "new", assignee: null,
    reporter: "Priya Shah", h: 90,
    description: "When a client is rate limited we return 429 but without Retry-After, so SDKs retry instantly." },
  { p: "WEB", title: "Search shows results from deleted products", sev: "major", labels: ["search"], fixed: "2.4.0",  priority: "high", status: "closed", resolution: "fixed", assignee: 2,
    reporter: "Alex Morgan", h: 160, closedH: 100,
    description: "Deleted products still appear in search for up to a day.",
    log: [[150, 2, "status", "started work"], [120, 2, "status", "marked it as fixed — waiting for a check"],
      [100, 0, "comment", "Checked on staging and production: deleted products disappear right away now."],
      [100, 0, "status", "checked the fix and closed it"]] },
  { p: "MOB", title: "App crashes when the camera permission is denied", sev: "blocker", labels: ["camera", "crash"], fixed: "3.1.4",  priority: "critical", status: "closed", resolution: "fixed", assignee: 3,
    reporter: "Store review", h: 220, closedH: 150, env: "iOS 17.6 · app 3.1.4",
    description: "Denying camera access on the scan screen closes the app.",
    log: [[215, 3, "status", "started work"], [190, 3, "status", "marked it as fixed — waiting for a check"], [150, 1, "status", "checked the fix and closed it"]] },
  { p: "WEB", title: "Footer links open in the same tab", sev: "trivial", labels: ["footer"],  priority: "low", status: "closed", resolution: "wont_fix", assignee: null,
    reporter: "Tom Becker", email: "tom@example.com", form: true, h: 130, closedH: 120,
    description: "Links to our blog in the footer should open in a new tab.",
    log: [[120, 0, "comment", "This is on purpose: opening new tabs without asking is bad for accessibility. Keeping it as is."],
      [120, 0, "status", "closed it as \"Won't fix\""]] },
  { p: "API", title: "Webhook retries sometimes send the same event twice", sev: "major", labels: ["webhooks"],  priority: "medium", status: "in_progress", assignee: 2,
    reporter: "Mei Chen", h: 55,
    description: "Customers see duplicate order.created events when the first delivery times out.",
    log: [[50, 2, "status", "started work"], [49, 2, "comment", "Adding an idempotency key to every delivery so receivers can skip repeats."]] },
  { p: "WEB", title: "Typo on the About page: “recieve”", sev: "trivial", labels: ["copy"],  priority: "low", status: "new", assignee: null,
    reporter: "Nora Lind", email: "nora@example.com", form: true, h: 2, description: "Second paragraph says “recieve”." },
];

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);

export async function seedDemo(tx: Sql, ws: { workspaceId: string; userId: string }) {
  const sizes = await prepareFiles();
  const team: { id: string; name: string }[] = [{ id: ws.userId, name: "Alex Morgan" }];
  for (const name of ["Priya Shah", "Diego Ramos", "Mei Chen"]) {
    const [u] = await tx`insert into core_users (app, email, name, is_demo)
      values ('bugboard', ${`${name.split(" ")[0]!.toLowerCase()}-${randomBytes(4).toString("hex")}@demo.local`}, ${name}, true) returning id`;
    await tx`insert into core_members (workspace_id, user_id, role) values (${ws.workspaceId}, ${u.id}, 'member')`;
    team.push({ id: u.id as string, name });
  }

  const projects: Record<string, { id: string; n: number }> = {};
  for (const [key, name, color, h] of [["WEB", "Web shop", "#2563eb", 900], ["MOB", "Mobile app", "#7c3aed", 800], ["API", "Public API", "#0f766e", 700]] as const) {
    const [p] = await tx`insert into bb_projects (workspace_id, name, key, color, report_token, created_at)
      values (${ws.workspaceId}, ${name}, ${key}, ${color}, ${newToken()}, ${hoursAgo(h)}) returning id`;
    projects[key] = { id: p.id as string, n: 0 };
  }

  const rel: Record<string, string> = {};
  for (const [key, version, ago] of RELEASES) {
    const [r] = await tx`insert into bb_releases (workspace_id, project_id, version, released_on)
      values (${ws.workspaceId}, ${projects[key]!.id}, ${version}, ${ago === null ? null : hoursAgo(ago * 24).toISOString().slice(0, 10)}) returning id`;
    rel[`${key} ${version}`] = r!.id as string;
  }
  const who = (a: number | string) => (typeof a === "number" ? team[a]!.name : a);
  // Oldest first, so numbers follow creation time.
  for (const b of [...BUGS].sort((x, y) => y.h - x.h)) {
    const p = projects[b.p]!;
    p.n++;
    const log = b.log ?? [];
    const updated = Math.min(b.h, ...log.map((l) => l[0]));
    const [row] = await tx`insert into bb_bugs (workspace_id, project_id, number, title, description, steps, expected, actual, environment,
        priority, status, resolution, assignee_id, reporter_name, reporter_email, from_form, created_at, updated_at, closed_at)
      values (${ws.workspaceId}, ${p.id}, ${p.n}, ${b.title}, ${b.description}, ${b.steps ?? ""}, ${b.expected ?? ""}, ${b.actual ?? ""},
        ${b.env ?? ""}, ${b.priority}, ${b.status}, ${b.resolution ?? null}, ${b.assignee === null ? null : team[b.assignee]!.id},
        ${b.reporter}, ${b.email ?? ""}, ${b.form ?? false}, ${hoursAgo(b.h)}, ${hoursAgo(updated)},
        ${b.closedH === undefined ? null : hoursAgo(b.closedH)}) returning id`;
    await tx`update bb_bugs set severity = ${b.sev ?? "major"}, labels = ${b.labels ?? []}, regression = ${b.regression ?? false},
      found_in = ${b.found ? rel[`${b.p} ${b.found}`]! : null}, fixed_in = ${b.fixed ? rel[`${b.p} ${b.fixed}`]! : null} where id = ${row.id}`;
    await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body, created_at)
      values (${ws.workspaceId}, ${row.id}, ${b.reporter}, 'created', ${b.form ? "reported it with the public form" : "reported it"}, ${hoursAgo(b.h)})`;
    for (const k of b.files ?? []) {
      const f = FILES[k]!;
      await tx`insert into bb_files (workspace_id, bug_id, name, mime, size_bytes, storage_key, uploader_name, created_at)
        values (${ws.workspaceId}, ${row.id}, ${f.name}, ${f.mime}, ${sizes[k]!}, ${f.key}, ${b.reporter}, ${hoursAgo(b.h)})`;
    }
    for (const [h, actor, kind, body] of log) {
      await tx`insert into bb_events (workspace_id, bug_id, actor, kind, body, created_at)
        values (${ws.workspaceId}, ${row.id}, ${who(actor)}, ${kind}, ${body}, ${hoursAgo(h)})`;
    }
  }
  for (const p of Object.values(projects)) await tx`update bb_projects set next_number = ${p.n + 1} where id = ${p.id}`;

  // G13: the login bug came with the page address and pasted console/network evidence (no secrets: they are removed on save).
  await tx`update bb_bugs set page_url = 'https://app.example.com/login?next=%2Fsettings',
      console_log = ${"Uncaught (in promise) Error: Session expired\nGET https://api.example.com/v1/session 401 (Unauthorized)\nWarning: Can't perform a React state update on an unmounted component."},
      network_log = ${"POST https://api.example.com/v1/login 200\nGET https://api.example.com/v1/session 401"}
    where workspace_id = ${ws.workspaceId} and title = 'Login sends me back to the login screen'`;
  // Two reproduction templates: one for the web shop's checkout, one shared by every project.
  await tx`insert into bb_templates (workspace_id, project_id, name, steps, expected, actual, environment)
    values (${ws.workspaceId}, ${projects.WEB!.id}, 'Checkout problem', ${"1. Add any product to the cart\n2. Open the cart and press Checkout\n3. Pay with the test card 4242 4242 4242 4242"},
      'The order is placed and the receipt page opens', 'Describe what you saw instead', 'Browser · phone or computer · app version'),
      (${ws.workspaceId}, null, 'Sign-in problem', ${"1. Sign out\n2. Open the sign-in page\n3. Sign in with your usual account"},
      'You land on your dashboard', 'Describe where you ended up', '')`;
}
