import "server-only";
import { randomBytes } from "node:crypto";
import type { Sql } from "@p10/core/db.ts";
import { storage } from "@p10/core/storage.ts";
import { makePdf } from "./minipdf.ts";
import { mockupPng } from "./minipng.ts";

export const newToken = () => randomBytes(18).toString("base64url");

type SeedFile = { key: string; name: string; mime: string; make: () => Uint8Array };
const FILES: Record<string, SeedFile> = {
  homeA: { key: "seed/homepage-v2.png", name: "Homepage design v2.png", mime: "image/png", make: () => mockupPng("#0f766e", 0) },
  homeB: { key: "seed/pricing-page.png", name: "Pricing page.png", mime: "image/png", make: () => mockupPng("#0f766e", 1) },
  cafe: { key: "seed/menu-site.png", name: "Online menu design.png", mime: "image/png", make: () => mockupPng("#c2410c", 0) },
  med: { key: "seed/patient-app.png", name: "Patient app screens.png", mime: "image/png", make: () => mockupPng("#2563eb", 1) },
  brand: { key: "seed/brand-guidelines.pdf", name: "Brand guidelines.pdf", mime: "application/pdf", make: () => makePdf("Brand guidelines", "# Logo\nUse the full-colour logo on light backgrounds and the white logo on dark backgrounds. Keep clear space equal to the height of the letter B.\n\n# Colours\nPrimary teal #0F766E. Accent green #22C55E. Text ink #0F1222.\n\n# Type\nHeadlines in a geometric sans at weight 700. Body text at 16 px with 1.6 line height.") },
  scope: { key: "seed/scope-of-work.pdf", name: "Scope of work.pdf", mime: "application/pdf", make: () => makePdf("Scope of work", "# Deliverables\nNew marketing website (8 pages), pricing page, blog template and a style guide.\n\n# Timeline\nDesign: 3 weeks. Build: 4 weeks. Launch: week 8.\n\n# Fee\n24,000 USD in three payments.") },
  invoice: { key: "seed/invoice-1042.pdf", name: "Invoice 1042.pdf", mime: "application/pdf", make: () => makePdf("Invoice 1042", "Design phase, milestone 1 of 3.\n\nAmount due: 8,000 USD\nDue date: within 30 days.") },
  menu: { key: "seed/menu-copy.pdf", name: "Menu copy (from client).pdf", mime: "application/pdf", make: () => makePdf("Spring menu", "# Breakfast\nAvocado toast - 9\nGranola bowl - 7\n\n# Coffee\nFlat white - 3.5\nOat latte - 4") },
};

const g = globalThis as unknown as { __csSeed?: Promise<Record<string, number>> };
/** Writes the demo files to storage once per process; every demo workspace points at the same files. */
function prepareFiles() {
  g.__csSeed ??= (async () => {
    const store = storage("clientspace");
    const sizes: Record<string, number> = {};
    for (const [k, f] of Object.entries(FILES)) {
      const bytes = f.make();
      if (!(await store.get(f.key))) await store.put(f.key, bytes, f.mime);
      sizes[k] = bytes.byteLength;
    }
    return sizes;
  })().catch((e) => {
    g.__csSeed = undefined;
    throw e;
  });
  return g.__csSeed;
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
const day = (offset: number) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10);

export async function seedDemo(tx: Sql, ws: { workspaceId: string; userId: string }) {
  const sizes = await prepareFiles();
  const me = "Alex Morgan";

  async function client(name: string, contact: string, email: string, color: string, h: number) {
    const [c] = await tx`insert into cs_clients (workspace_id, name, contact_name, contact_email, color, portal_token, created_at)
      values (${ws.workspaceId}, ${name}, ${contact}, ${email}, ${color}, ${newToken()}, ${hoursAgo(h)}) returning id`;
    return c.id as string;
  }
  async function file(clientId: string, k: string, h: number, fromClient = false, uploader = me) {
    const f = FILES[k]!;
    const [row] = await tx`insert into cs_files (workspace_id, client_id, name, mime, size_bytes, storage_key, from_client, uploader_name, created_at)
      values (${ws.workspaceId}, ${clientId}, ${f.name}, ${f.mime}, ${sizes[k]!}, ${f.key}, ${fromClient}, ${uploader}, ${hoursAgo(h)}) returning id`;
    await act(clientId, uploader, fromClient, `uploaded ${f.name}`, h);
    return row.id as string;
  }
  async function act(clientId: string, actor: string, fromClient: boolean, text: string, h: number) {
    await tx`insert into cs_activity (workspace_id, client_id, actor, from_client, text, created_at)
      values (${ws.workspaceId}, ${clientId}, ${actor}, ${fromClient}, ${text}, ${hoursAgo(h)})`;
  }
  async function approval(clientId: string, title: string, description: string, fileId: string | null,
    status: "pending" | "approved" | "changes", h: number, due: number | null, decidedBy: string | null, comments: [boolean, string, string, number][] = [], version = 1) {
    const [a] = await tx`insert into cs_approvals (workspace_id, client_id, title, description, file_id, status, due_date, version, decided_by, decided_at, created_at)
      values (${ws.workspaceId}, ${clientId}, ${title}, ${description}, ${fileId}, ${status}, ${due === null ? null : day(due)}, ${version},
        ${decidedBy}, ${status === "pending" ? null : hoursAgo(h - 3)}, ${hoursAgo(h)}) returning id`;
    await act(clientId, me, false, `asked for approval: ${title}`, h);
    for (const [fromClient, author, body, ch] of comments) {
      await tx`insert into cs_comments (approval_id, workspace_id, from_client, author_name, body, created_at)
        values (${a.id}, ${ws.workspaceId}, ${fromClient}, ${author}, ${body}, ${hoursAgo(ch)})`;
    }
    if (status !== "pending") await act(clientId, decidedBy!, true, `${status === "approved" ? "approved" : "requested changes on"} ${title}`, h - 3);
  }

  const bright = await client("Brightlabs", "Hannah Lee", "hannah@brightlabs.io", "#0f766e", 400);
  const scope = await file(bright, "scope", 390);
  await approval(bright, "Scope of work", "Please confirm the deliverables, timeline and fee.", scope, "approved", 388, null, "Hannah Lee",
    [[true, "Hannah Lee", "All good, signed on our side.", 385]]);
  await file(bright, "brand", 200);
  const homeA = await file(bright, "homeA", 30);
  await approval(bright, "Homepage design", "Second round with the shorter headline and the new customer logos.", homeA, "pending", 30, 2, null,
    [[true, "Hannah Lee", "Looks great! One question: can the logos be greyscale?", 20], [false, me, "Yes, we can do greyscale logos. Approve when ready and we will include it.", 18]], 2);
  const homeB = await file(bright, "homeB", 6);
  await approval(bright, "Pricing page", "Three plans with a yearly toggle and FAQ.", homeB, "pending", 6, 4, null);
  await file(bright, "invoice", 50);

  const MS: [string, number, boolean][] = [["Kick-off and scope", -16, true], ["Brand and style guide", -8, true], ["Homepage and pricing designs", 3, false], ["Website build", 20, false], ["Launch", 35, false]];
  for (const [i, [title, due, done]] of MS.entries()) {
    await tx`insert into cs_milestones (workspace_id, client_id, title, due_date, done_at, position)
      values (${ws.workspaceId}, ${bright}, ${title}, ${day(due)}, ${done ? new Date(Date.now() + due * 86400_000) : null}, ${i})`;
  }
  await tx`insert into cs_requests (workspace_id, client_id, title, note, due_date) values
    (${ws.workspaceId}, ${bright}, 'Customer logos', 'SVG or PNG for the 6 logos on the homepage.', ${day(2)}),
    (${ws.workspaceId}, ${bright}, 'Team photos', 'Any size; we will crop them.', ${day(6)})`;
  await act(bright, me, false, "asked for customer logos and team photos", 20);
  await tx`insert into cs_tasks (workspace_id, client_id, title, due_date) values
    (${ws.workspaceId}, ${bright}, 'Book the design review call', ${day(1)}),
    (${ws.workspaceId}, ${bright}, 'Share access to your domain registrar', ${day(10)})`;

  const cafe = await client("Verde Café", "Marco Bianchi", "marco@verdecafe.it", "#c2410c", 300);
  await file(cafe, "menu", 120, true, "Marco Bianchi");
  const menuSite = await file(cafe, "cafe", 72);
  await approval(cafe, "Online menu design", "Mobile-first menu with photos and allergen icons.", menuSite, "changes", 72, -1, "Marco Bianchi",
    [[true, "Marco Bianchi", "Please make the prices bigger and add our opening hours at the top.", 66]]);

  const med = await client("Nordic Med", "Emma Johansson", "emma@nordicmed.se", "#2563eb", 150);
  const app = await file(med, "med", 26);
  await approval(med, "Patient app screens", "Booking flow, reminders and the results screen.", app, "pending", 100, 1, null);

  // G8: the demo clients are fully set up, and Brightline has two projects (one finished).
  await tx`update cs_clients set access_set = true, shared_at = created_at, welcomed_at = created_at + interval '2 hours' where workspace_id = ${ws.workspaceId}`;
  const [web] = await tx`insert into cs_projects (workspace_id, client_id, name, created_at) values (${ws.workspaceId}, ${bright}, 'Website redesign', ${hoursAgo(400)}) returning id`;
  const [brandP] = await tx`insert into cs_projects (workspace_id, client_id, name, status, created_at) values (${ws.workspaceId}, ${bright}, 'Brand refresh', 'done', ${hoursAgo(600)}) returning id`;
  await tx`update cs_milestones set project_id = ${web!.id} where client_id = ${bright}`;
  await tx`update cs_requests set project_id = ${web!.id} where client_id = ${bright}`;
  await tx`update cs_tasks set project_id = ${web!.id} where client_id = ${bright}`;
  await tx`update cs_approvals set project_id = case when title in ('Homepage design', 'Pricing page') then ${web!.id}::uuid else ${brandP!.id}::uuid end where client_id = ${bright}`;
}
