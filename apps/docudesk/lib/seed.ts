import "server-only";
import { createHash } from "node:crypto";
import type { Sql } from "@p10/core/db.ts";
import { storage } from "@p10/core/storage.ts";
import { chunkPages, extractText } from "./extract.ts";
import { makePdf } from "./minipdf.ts";

type SeedDoc = {
  slug: string; title: string; folder: string; tags: string[]; daysAgo: number; body: string; md?: boolean;
  /** Demo of the library views: archived, or in the trash since N days. */
  archived?: boolean; trashedDaysAgo?: number;
  /** An older version of this document, for the version history demo. */
  previous?: { body: string; daysAgo: number; note: string };
};

const DOCS: SeedDoc[] = [
  {
    slug: "employee-handbook-2026",
    title: "Employee Handbook 2026",
    folder: "People & HR",
    tags: ["policy", "hr"],
    daysAgo: 40,
    body: `# Welcome to Northwind Studio
This handbook explains how we work, what you can expect from us and what we expect from you. It applies to every full-time and part-time employee.

# Working hours and remote work
Our core hours are 10:00 to 16:00 in your local time zone. Outside core hours you may plan your own day. Employees can work fully remote or from any company office. Remote employees receive a one-time home office budget of 600 USD and an internet allowance of 40 USD per month.

# Paid time off
Every full-time employee receives 24 days of paid vacation per calendar year, plus local public holidays. Unused vacation days can be carried over up to a maximum of 5 days into the next year. Please request vacation at least two weeks in advance through the HR portal. Sick leave is unlimited within reason; after three consecutive sick days a doctor's note is required.

# Parental leave
Primary caregivers receive 20 weeks of fully paid parental leave. Secondary caregivers receive 8 weeks of fully paid leave, which can be taken within the first year.

# Learning budget
Each employee has a yearly learning budget of 1,200 USD for courses, books and conferences. Ask your manager to approve the spend before booking.

# Performance reviews
Reviews happen twice a year, in April and October. Salary changes are discussed during the October review.

# Equipment
New employees choose a laptop (MacBook Pro or ThinkPad X1). Equipment remains company property and must be returned within 10 days after the last working day.`,
  },
  {
    slug: "msa-acme-corp",
    title: "Master Services Agreement - Acme Corp",
    folder: "Legal",
    tags: ["contract", "client"],
    daysAgo: 25,
    body: `# Parties
This Master Services Agreement is made between Northwind Studio ("Provider") and Acme Corporation ("Client"), effective 1 March 2026.

# Services
Provider will deliver design and software development services as described in each Statement of Work. Each Statement of Work lists the scope, timeline, milestones and fees.

# Fees and payment
Client will pay all invoices within 30 days of the invoice date (net 30). Late payments carry interest of 1.5 percent per month. Fees are in US dollars and exclude taxes.

# Term and termination
This agreement runs for 24 months and renews automatically for 12-month periods. Either party may terminate the agreement with 60 days written notice. Either party may terminate immediately if the other party materially breaches the agreement and does not fix the breach within 15 days of notice.

# Confidentiality
Both parties will keep confidential information private for 5 years after the agreement ends.

# Intellectual property
After full payment, Client owns all deliverables created specifically for Client. Provider keeps ownership of its pre-existing tools and libraries and grants Client a perpetual licence to use them inside the deliverables.

# Limitation of liability
Each party's total liability is limited to the fees paid in the 12 months before the claim. Neither party is liable for indirect or consequential damages.`,
  },
  {
    slug: "q3-2026-sales-report",
    title: "Q3 2026 Sales Report",
    folder: "Finance",
    tags: ["report", "sales"],
    daysAgo: 12,
    body: `# Summary
Revenue for Q3 2026 was 1.84 million USD, up 22 percent from Q2 and 41 percent from Q3 2025. Gross margin improved to 68 percent.

# Revenue by region
North America: 920,000 USD (50 percent). Europe: 610,000 USD (33 percent). Asia Pacific: 310,000 USD (17 percent). Asia Pacific grew fastest at 58 percent quarter over quarter.

# New customers
We signed 37 new customers this quarter. The largest new contract is Acme Corporation at 240,000 USD per year. Average deal size grew to 49,700 USD.

# Churn
Customer churn was 2.1 percent, down from 3.4 percent in Q2. The main reason customers left was budget cuts.

# Outlook for Q4
We forecast Q4 revenue between 2.0 and 2.2 million USD. The pipeline currently holds 5.6 million USD in qualified opportunities.`,
  },
  {
    slug: "information-security-policy",
    title: "Information Security Policy",
    folder: "Legal",
    tags: ["policy", "security"],
    daysAgo: 60,
    body: `# Purpose
This policy protects company and customer data. Every employee and contractor must follow it.

# Passwords and sign-in
Use a password manager. Passwords must be at least 14 characters. Multi-factor authentication is required for email, code hosting and the cloud console.

# Devices
Laptops must use full-disk encryption and lock the screen after 5 minutes. Install security updates within 7 days of release.

# Data handling
Customer data may only be stored in approved systems. Never copy production data to a personal device. Delete customer data within 30 days after a contract ends unless the law requires longer storage.

# Reporting incidents
Report any suspected security incident to security@northwind.example within 1 hour. Do not try to investigate on your own.

# Access reviews
Managers review access rights every quarter and remove access within 24 hours when someone leaves the company.`,
  },
  {
    slug: "travel-expense-policy",
    title: "Travel and Expense Policy",
    folder: "Finance",
    tags: ["policy", "finance"],
    daysAgo: 33,
    previous: {
      daysAgo: 160,
      note: "First version",
      body: `# Booking travel
Book flights and hotels at least 14 days in advance. Economy class is standard for all flights.

# Hotel limits
Hotel costs are limited to 180 USD per night in major cities and 130 USD per night elsewhere.

# Meals
The daily meal allowance is 60 USD while travelling.

# Submitting expenses
Submit expenses with receipts within 30 days.`,
    },
    body: `# Booking travel
Book flights and hotels at least 14 days in advance. Economy class is standard for flights shorter than 6 hours; premium economy is allowed for longer flights.

# Hotel limits
Hotel costs are limited to 220 USD per night in major cities and 160 USD per night elsewhere.

# Meals
The daily meal allowance is 75 USD while travelling. Alcohol is not reimbursed except at approved client dinners.

# Submitting expenses
Submit expenses with receipts within 30 days. Expenses are reimbursed with the next monthly salary payment. Expenses above 500 USD need written approval from your manager before you spend the money.`,
  },
  {
    slug: "product-roadmap-2027",
    title: "Product Roadmap 2027",
    folder: "Product",
    tags: ["roadmap", "product"],
    daysAgo: 6,
    body: `# Vision
Make our client portal the simplest way for agencies to share work and get approvals.

# Q1 2027
Launch the mobile app for iOS and Android. Add single sign-on for enterprise customers.

# Q2 2027
Release AI summaries for long documents and meeting notes. Add a public API with webhooks.

# Q3 2027
Introduce usage-based pricing. Expand data hosting to the European Union region.

# Q4 2027
Ship offline mode and a redesigned dashboard. Reach 1,000 paying customers.

# Risks
Hiring two senior mobile engineers is the biggest risk for the Q1 timeline.`,
  },
  {
    slug: "office-lease-2023",
    title: "Office Lease 2023 (expired)",
    folder: "Legal",
    tags: ["lease"],
    daysAgo: 400,
    archived: true,
    body: `Office lease for the Lisbon office, 1 January 2023 to 31 December 2024.

Monthly rent: 4,200 EUR. Notice period: 3 months. The lease ended and was replaced by the co-working contract.`,
  },
  {
    slug: "holiday-party-draft",
    title: "Holiday Party Plan (draft)",
    folder: "People & HR",
    tags: ["events"],
    daysAgo: 20,
    trashedDaysAgo: 2,
    body: `Draft plan for the December holiday party. Venue options: rooftop bar or the office. Budget: 3,000 USD.

This draft was replaced by the final plan in the shared calendar.`,
  },
  {
    slug: "customer-onboarding-checklist",
    title: "Customer Onboarding Checklist",
    folder: "Product",
    tags: ["checklist", "customers"],
    daysAgo: 3,
    md: true,
    body: `# Customer onboarding checklist

## Day 1
- Send the welcome email and kickoff invite
- Create the customer workspace and invite their admins
- Share the onboarding guide

## Week 1
- Run the kickoff call (45 minutes)
- Import existing documents
- Set up single sign-on if the customer is on the Enterprise plan

## Week 2
- Train the customer's team (two 30-minute sessions)
- Agree on success goals for the first 90 days

## Day 30
- Health check call and satisfaction survey
- Hand over from onboarding to the account manager`,
  },
];

type Prepared = { key: string; mime: string; size: number; pages: string[]; sha: string; prev?: { key: string; size: number; pages: number; sha: string } };
// Named per data version: a running dev server keeps globals across edits, and an older cache lacks new fields.
const g = globalThis as unknown as { __ddSeedV3?: Promise<Map<string, Prepared>> };

/** Builds the demo files once per process, stores them, and reads their text back with the real extractor. */
function prepare(): Promise<Map<string, Prepared>> {
  g.__ddSeedV3 ??= (async () => {
    const store = storage("docudesk");
    const out = new Map<string, Prepared>();
    for (const d of DOCS) {
      const file = `${d.slug}.${d.md ? "md" : "pdf"}`;
      const bytes = d.md ? new TextEncoder().encode(d.body) : makePdf(d.title, d.body);
      const ex = await extractText(file, bytes);
      if ("error" in ex) throw new Error(`seed ${d.slug}: ${ex.error}`);
      const key = `seed/${file}`;
      if (!(await store.get(key))) await store.put(key, bytes, ex.mime);
      const sha = createHash("sha256").update(bytes).digest("hex");
      let prev: Prepared["prev"];
      if (d.previous) {
        const pb = makePdf(d.title, d.previous.body);
        const pkey = `seed/${d.slug}-v1.pdf`;
        if (!(await store.get(pkey))) await store.put(pkey, pb, "application/pdf");
        prev = { key: pkey, size: pb.byteLength, pages: 1, sha: createHash("sha256").update(pb).digest("hex") };
      }
      out.set(d.slug, { key, mime: ex.mime, size: bytes.byteLength, pages: ex.pages, sha, prev });
    }
    return out;
  })().catch((e) => {
    g.__ddSeedV3 = undefined;
    throw e;
  });
  return g.__ddSeedV3;
}

export async function seedDemo(tx: Sql, ws: { workspaceId: string; userId: string }) {
  const prepared = await prepare();
  const folderIds = new Map<string, string>();
  const ids = new Map<string, string>();
  for (const name of [...new Set(DOCS.map((d) => d.folder))]) {
    const [f] = await tx`insert into dd_folders (workspace_id, name) values (${ws.workspaceId}, ${name}) returning id`;
    folderIds.set(name, f.id as string);
  }
  for (const d of DOCS) {
    const p = prepared.get(d.slug)!;
    const when = new Date(Date.now() - d.daysAgo * 86400_000);
    const [doc] = await tx`insert into dd_documents
      (workspace_id, folder_id, title, file_name, mime, size_bytes, pages, storage_key, content, tags, uploaded_by, created_at, updated_at,
       sha256, version, version_note)
      values (${ws.workspaceId}, ${folderIds.get(d.folder)!}, ${d.title}, ${p.key.slice(5)}, ${p.mime}, ${p.size},
        ${p.pages.length}, ${p.key}, ${p.pages.join("\n\n")}, ${d.tags}, ${ws.userId}, ${when}, ${when},
        ${p.sha}, ${p.prev ? 2 : 1}, ${p.prev ? "Hotel and meal limits raised" : ""})
      returning id`;
    if (p.prev && d.previous) {
      await tx`insert into dd_versions (document_id, workspace_id, version, note, file_name, mime, size_bytes, pages, storage_key, sha256, uploaded_by, created_at)
        values (${doc.id}, ${ws.workspaceId}, 1, ${d.previous.note}, ${p.prev.key.slice(5)}, 'application/pdf', ${p.prev.size}, ${p.prev.pages},
          ${p.prev.key}, ${p.prev.sha}, ${ws.userId}, ${new Date(Date.now() - d.previous.daysAgo * 86400_000)})`;
    }
    for (const [i, c] of chunkPages(p.pages).entries()) {
      await tx`insert into dd_chunks (document_id, workspace_id, idx, page, body)
        values (${doc.id}, ${ws.workspaceId}, ${i}, ${c.page}, ${c.body})`;
    }
    await tx`insert into dd_activity (workspace_id, user_id, document_id, action, detail, created_at)
      values (${ws.workspaceId}, ${ws.userId}, ${doc.id}, 'upload', ${d.title}, ${when})`;
    if (d.archived) await tx`update dd_documents set archived_at = ${new Date(when.getTime() + 86400_000)} where id = ${doc.id}`;
    if (d.trashedDaysAgo !== undefined) {
      const at = new Date(Date.now() - d.trashedDaysAgo * 86400_000);
      await tx`update dd_documents set trashed_at = ${at} where id = ${doc.id}`;
      await tx`insert into dd_activity (workspace_id, user_id, document_id, action, detail, created_at)
        values (${ws.workspaceId}, ${ws.userId}, ${doc.id}, 'trash', ${d.title}, ${at})`;
    }
    ids.set(d.slug, doc.id as string);
  }
  // A few personal favorites and recently opened documents, so every library view has something to show.
  for (const slug of ["employee-handbook-2026", "q3-2026-sales-report"]) {
    const id = ids.get(slug);
    if (id) await tx`insert into dd_favorites (user_id, document_id) values (${ws.userId}, ${id})`;
  }
  for (const [i, slug] of ["customer-onboarding-checklist", "msa-acme-corp", "employee-handbook-2026"].entries()) {
    const id = ids.get(slug);
    if (id) await tx`insert into dd_views (user_id, document_id, viewed_at) values (${ws.userId}, ${id}, ${new Date(Date.now() - (i + 1) * 3600_000)})`;
  }
}
