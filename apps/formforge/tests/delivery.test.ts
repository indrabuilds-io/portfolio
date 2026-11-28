import { describe, expect, it } from "vitest";
import { checkWebhookUrl, isPrivateAddress, notificationEmail, retentionCutoff, sign, validEmailList, verify, webhookBody } from "../lib/delivery.ts";
import { detectUpload } from "../lib/filetype.ts";
import type { Field } from "../lib/fields.ts";

const fields: Field[] = [
  { id: "p1", type: "page", label: "Start", help: "", required: false, options: [] },
  { id: "name", type: "short", label: "Name", help: "", required: true, options: [] },
  { id: "days", type: "multi", label: "Days", help: "", required: false, options: ["Mon", "Tue"] },
  { id: "note", type: "long", label: "Note", help: "", required: false, options: [] },
];
const sub = { number: 7, created_at: "2026-11-24T10:00:00Z", answers: { name: "Ana", days: ["Mon", "Tue"] } };

describe("signed webhooks", () => {
  it("signs, verifies, and refuses changed bodies, wrong secrets and old requests", () => {
    const body = webhookBody({ id: "f1", title: "Sign-up" }, sub, fields);
    const now = 1_800_000_000;
    const sig = sign("s3cret", now, body);
    expect(sig).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(verify("s3cret", sig, now, body, now)).toBe(true);
    expect(verify("s3cret", sig, now, body.replace("Ana", "Bob"), now)).toBe(false);
    expect(verify("other", sig, now, body, now)).toBe(false);
    expect(verify("s3cret", sig, now, body, now + 301)).toBe(false);
  });
  it("sends only answered questions, with their text, and no page breaks", () => {
    expect(JSON.parse(webhookBody({ id: "f1", title: "Sign-up" }, sub, fields)).submission).toEqual({
      number: 7, created_at: "2026-11-24T10:00:00.000Z",
      answers: [{ id: "name", question: "Name", value: "Ana" }, { id: "days", question: "Days", value: ["Mon", "Tue"] }],
    });
  });
  it("never posts to the server's own network", () => {
    for (const ip of ["10.0.0.5", "127.0.0.1", "169.254.169.254", "172.20.1.1", "192.168.1.9", "::1", "fd00::1", "::ffff:10.1.2.3"]) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700::1111"]) expect(isPrivateAddress(ip)).toBe(false);
    expect(checkWebhookUrl("http://example.com/x", false)).toEqual({ error: "The address must start with https://." });
    expect(checkWebhookUrl("https://169.254.169.254/latest", false)).toEqual({ error: "That address points to a private network." });
    expect(checkWebhookUrl("http://localhost:4000/hook", false)).toMatchObject({ error: expect.any(String) });
    expect(checkWebhookUrl("http://localhost:4000/hook", true)).toEqual({ url: "http://localhost:4000/hook" });
    expect(checkWebhookUrl("https://user:pw@example.com/", false)).toEqual({ error: "Leave user names and passwords out of the address." });
    expect(checkWebhookUrl("https://hooks.example.com/forms", false)).toEqual({ url: "https://hooks.example.com/forms" });
  });
});

describe("notifications and retention", () => {
  it("writes a readable email", () => {
    const e = notificationEmail({ title: "Sign-up" }, sub, fields, "https://app/f/1?tab=answers");
    expect(e.subject).toBe("New answer #7 to “Sign-up”");
    expect(e.text).toBe("Name\n  Ana\n\nDays\n  Mon, Tue\n\nSee all answers: https://app/f/1?tab=answers");
  });
  it("checks the address list", () => {
    expect(validEmailList("a@x.io, B@x.io a@x.io")).toEqual(["a@x.io", "b@x.io"]);
    expect(validEmailList("a@x.io, nope")).toEqual({ error: "“nope” is not a valid email address." });
  });
  it("works out the deletion cutoff", () => {
    expect(retentionCutoff(30, new Date("2026-11-24T00:00:00Z"))?.toISOString()).toBe("2026-10-25T00:00:00.000Z");
    expect(retentionCutoff(0, new Date())).toBeNull();
  });
});

describe("file uploads", () => {
  it("trusts the bytes, not the name", () => {
    expect(detectUpload("cv.pdf", new TextEncoder().encode("%PDF-1.7 ..."))).toEqual({ mime: "application/pdf" });
    expect(detectUpload("cv.pdf", new TextEncoder().encode("<svg onload=alert(1)>"))).toMatchObject({ error: expect.stringContaining("Please attach") });
    expect(detectUpload("notes.txt", new TextEncoder().encode("<script>x</script>"))).toEqual({ error: "This does not look like a plain text file." });
    expect(detectUpload("cv.docx", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1]))).toMatchObject({ mime: expect.stringContaining("wordprocessing") });
    expect(detectUpload("big.pdf", new Uint8Array(5 * 1024 * 1024))).toEqual({ error: "Files can be up to 4 MB." });
  });
});
