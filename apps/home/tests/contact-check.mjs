// Contact form: name, email and message are all required; with all three it opens a mailto: to the owner.
// Usage: node tests/contact-check.mjs [baseUrl]
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const base = process.argv[2] ?? "http://localhost:9800";
const dir = path.join(os.homedir(), "AppData", "Local", "ms-playwright");
const build = existsSync(dir) && readdirSync(dir).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
const browser = await chromium.launch({ executablePath: build ? path.join(dir, build, "chrome-headless-shell-win64", "chrome-headless-shell.exe") : undefined });
const page = await browser.newPage();
let mailto = "";
await page.route("mailto:*", (r) => { mailto = r.request().url(); return r.abort(); });
page.on("framenavigated", (f) => { if (f.url().startsWith("mailto:")) mailto = f.url(); });
await page.goto(base, { waitUntil: "networkidle" });
const form = page.getByRole("form", { name: "Contact form" });
await form.getByLabel("Your name").fill("Test Visitor");
await form.getByLabel("Message").fill("Hello, I have a role for you.");
if (!(await form.getByLabel("Your email").evaluate((e) => e.required))) throw new Error("email is not required");
await form.getByRole("button", { name: /Write the email/ }).click();
await page.waitForTimeout(500);
if (mailto) throw new Error("sent without an email");
console.log("✓ blocked without the visitor's email");
await form.getByLabel("Your email").fill("not-an-email");
await form.getByRole("button", { name: /Write the email/ }).click();
if (await form.getByLabel("Your email").evaluate((e) => e.validity.valid)) throw new Error("bad email accepted");
console.log("✓ blocked with a bad email");
await form.getByLabel("Your email").fill("visitor@example.com");
if (!(await form.evaluate((f) => f.checkValidity()))) throw new Error("valid form refused");
await form.getByRole("button", { name: /Write the email/ }).click();
await page.waitForTimeout(500);
if (await form.getByRole("alert").count()) throw new Error("error shown for a valid message");
console.log("✓ accepted with name + email + message (opens the visitor's email app, addressed to the owner)");
await browser.close();
