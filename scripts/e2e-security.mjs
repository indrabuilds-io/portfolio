// G1 security checks on one app (default DocuDesk): health, page headers, invites + roles (viewer is read-only),
// two-step sign-in, forgot/reset password, sign-in rate limit.
// Usage: node scripts/e2e-security.mjs [app] [port]   (the app must be running; restart it first so limits are fresh)
import { chromium } from "playwright";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { base32Decode, codeAt } from "../packages/core/src/totp.ts";

const app = process.argv[2] ?? "docudesk";
const base = `http://localhost:${process.argv[3] ?? 9801}`;
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const exe = process.env.PW_CHROME ?? (build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined);
const browser = await chromium.launch({ executablePath: exe });

let passed = 0;
const failed = [];
async function step(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed.push(name); await Promise.all(browser.contexts().flatMap((c) => c.pages()).map((pg, i) => pg.screenshot({ path: path.join(os.tmpdir(), `sec-fail-${failed.length}-${i}.png`) }).catch(() => {}))); console.log(`  ✗ ${name}\n    ${String(e.message ?? e).split("\n")[0]}`); }
}
const tag = Date.now().toString(36);
const owner = { name: "Olivia Owner", email: `owner-${tag}@example.com`, password: "first-pass-123" };
const mate = { name: "Victor Viewer", email: `viewer-${tag}@example.com`, password: "viewer-pass-123" };
const codeNow = (secret) => codeAt(base32Decode(secret), Math.floor(Date.now() / 30_000));

const ctxA = await browser.newContext();
const a = await ctxA.newPage();
const ctxB = await browser.newContext();
const b = await ctxB.newPage();
console.log(`${app} security (${base})`);

await step("health check answers with the database status", async () => {
  const r = await a.request.get(`${base}/api/health`);
  const j = await r.json();
  if (r.status() !== 200 || j.status !== "ok" || j.db !== "ok") throw new Error(`${r.status()} ${JSON.stringify(j)}`);
});

await step("pages send a content security policy; file routes keep their own", async () => {
  const r = await a.request.get(`${base}/login`);
  const csp = r.headers()["content-security-policy"] ?? "";
  if (!csp.includes("object-src 'none'") || !csp.includes("frame-ancestors 'self'")) throw new Error(`page CSP: ${csp}`);
  const h = await a.request.get(`${base}/api/health`);
  if (h.headers()["content-security-policy"]) throw new Error("API route got the page policy");
});

await step("owner signs up", async () => {
  await a.goto(`${base}/signup`);
  await a.getByLabel("Your name").fill(owner.name);
  await a.getByLabel("Email").fill(owner.email);
  await a.getByLabel("Password").fill(owner.password);
  await a.getByRole("button", { name: "Create account" }).click();
  await a.waitForURL(`${base}/app`);
});

let invite = "";
await step("owner invites a viewer and gets a link", async () => {
  await a.goto(`${base}/app/account`);
  const form = a.getByRole("form", { name: "Invite a teammate" });
  await form.getByLabel("Teammate email").fill(mate.email);
  await form.getByLabel("Role for the invite").selectOption("viewer");
  await form.getByRole("button", { name: "Invite" }).click();
  const box = a.getByLabel("Invite link (valid 7 days)");
  await box.waitFor();
  invite = await box.inputValue();
  if (!invite.startsWith(`${base}/invite/`)) throw new Error(invite);
  await a.reload();
  await a.getByRole("list", { name: "Open invites" }).getByText(mate.email).waitFor();
});

await step("the invited person creates an account and joins as viewer", async () => {
  await b.goto(invite);
  await b.getByRole("heading", { name: /^Join / }).waitFor();
  await b.getByLabel("Your name").fill(mate.name);
  await b.getByLabel("Password").fill(mate.password);
  await b.getByRole("button", { name: "Join the workspace" }).click();
  await b.waitForURL(`${base}/app`);
  await b.getByText("View-only access").first().waitFor();
});

await step("the invite link works only once", async () => {
  const p = await ctxA.newPage();
  await p.goto(invite);
  await p.getByRole("heading", { name: "This invite has expired" }).waitFor();
  await p.close();
});

if (app === "docudesk") await step("a viewer cannot change anything (upload refused on the server)", async () => {
  b.on("pageerror", () => {});
  await b.goto(`${base}/app`);
  const file = path.join(os.tmpdir(), `viewer-${tag}.txt`);
  writeFileSync(file, "A viewer should not be able to upload this file.");
  await b.locator("#file-input").setInputFiles(file);
  await b.waitForTimeout(2500);
  if (await b.getByText(/file uploaded/).count()) throw new Error("viewer upload succeeded");
  await a.goto(`${base}/app`);
  if (await a.getByText(`viewer-${tag}`).count()) throw new Error("viewer's file is in the workspace");
});

await step("owner makes the viewer a member; the view-only note disappears", async () => {
  await a.goto(`${base}/app/account`);
  const row = a.getByRole("form", { name: `Role of ${mate.name}` });
  await row.getByLabel(`Role for ${mate.name}`).selectOption("member");
  await row.getByRole("button", { name: "Save" }).click();
  await a.waitForTimeout(800);
  await b.goto(`${base}/app`);
  if (await b.getByText("View-only access").count()) throw new Error("still view-only");
});

await step("the last owner cannot demote themselves", async () => {
  await a.goto(`${base}/app/account`);
  const row = a.getByRole("form", { name: `Role of ${owner.name}` });
  await row.getByLabel(`Role for ${owner.name}`).selectOption("member");
  await row.getByRole("button", { name: "Save" }).click();
  await row.getByText("at least one owner").waitFor();
});

let secret = "";
await step("owner turns on two-step sign-in with a code from the authenticator", async () => {
  await a.goto(`${base}/app/account`);
  await a.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const key = a.getByLabel("Setup key — type it into your authenticator app");
  await key.waitFor();
  secret = await key.inputValue();
  const form = a.getByRole("form", { name: "Confirm two-step sign-in" });
  await form.getByLabel("Code from the app").fill("000000");
  await form.getByRole("button", { name: "Turn on" }).click();
  await form.getByText("That code is not right").waitFor();
  await form.getByLabel("Code from the app").fill(codeNow(secret));
  await form.getByRole("button", { name: "Turn on" }).click();
  await a.getByText("Two-step sign-in is on").waitFor();
});

await step("signing in now needs the code; a wrong code is refused", async () => {
  await a.getByRole("button", { name: "Sign out" }).click();
  await a.waitForURL(`${base}/`);
  await a.goto(`${base}/login`);
  await a.getByLabel("Email").fill(owner.email);
  await a.getByLabel("Password").fill(owner.password);
  await a.getByRole("button", { name: "Sign in" }).click();
  const form = a.getByRole("form", { name: "Two-step code" });
  await form.getByLabel("6-digit code").fill("123456");
  await form.getByRole("button", { name: "Confirm" }).click();
  await a.getByText("That code is not right").waitFor();
  await a.getByRole("form", { name: "Two-step code" }).getByLabel("6-digit code").fill(codeNow(secret));
  await a.getByRole("form", { name: "Two-step code" }).getByRole("button", { name: "Confirm" }).click();
  await a.waitForURL(`${base}/app`);
});

await step("forgot password gives a one-hour link; the new password works and old sessions end", async () => {
  const c = await browser.newContext();
  const p = await c.newPage();
  await p.goto(`${base}/login`);
  await p.getByRole("link", { name: "Forgot password?" }).click();
  await p.waitForURL(`${base}/forgot`);
  await p.getByLabel("Email").fill(mate.email);
  await p.getByRole("button", { name: "Get a reset link" }).click();
  await p.getByText("If an account uses that email").waitFor();
  const box = p.getByLabel(/Reset link/);
  if (!(await box.count())) {
    // Production build: no email service yet, so the link is never shown on screen (by design).
    await p.getByText("Email sending is switched on at launch").waitFor();
    console.log("    (production: reset link hidden until email is connected — rest of the reset flow runs in dev)");
    await c.close();
    return;
  }
  const link = await box.inputValue();
  await p.goto(link);
  await p.getByLabel("New password", { exact: true }).fill("brand-new-pass-456");
  await p.getByRole("button", { name: "Save new password" }).click();
  await p.waitForURL(/\/login/);
  await p.getByLabel("Email").fill(mate.email);
  await p.getByLabel("Password").fill("brand-new-pass-456");
  await p.getByRole("button", { name: "Sign in" }).click();
  await p.waitForURL(`${base}/app`);
  await b.goto(`${base}/app`);
  await b.waitForURL(/\/login/); // the session from before the reset is gone
  await p.goto(link);
  await p.getByRole("heading", { name: "This link has expired" }).waitFor();
  await c.close();
});

await step("unknown emails get the same forgot-password answer", async () => {
  const p = await ctxB.newPage();
  await p.goto(`${base}/forgot`);
  await p.getByLabel("Email").fill(`nobody-${tag}@example.com`);
  await p.getByRole("button", { name: "Get a reset link" }).click();
  await p.getByText("If an account uses that email").waitFor();
  if (await p.getByLabel(/Reset link/).count()) throw new Error("a link was made for an unknown email");
  await p.close();
});

await step("repeated wrong passwords are paused", async () => {
  const fresh = await browser.newContext();
  const p = await fresh.newPage();
  let paused = false;
  for (let i = 0; i < 10 && !paused; i++) {
    await p.goto(`${base}/login`);
    await p.getByLabel("Email").fill(`guess-${tag}@example.com`);
    await p.getByLabel("Password").fill(`wrong-${i}`);
    await p.getByRole("button", { name: "Sign in" }).click();
    const msg = p.locator(".form-error");
    await msg.waitFor();
    paused = (await msg.innerText()).includes("Too many sign-in attempts");
  }
  if (!paused) throw new Error("never paused");
  await fresh.close();
});

await browser.close();
console.log(`\n${passed}/${passed + failed.length} passed`);
process.exit(failed.length ? 1 : 0);
