/**
 * Webhooks, notification emails and data retention: the pure parts, unit tested.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { answerFields, display, type Answers, type Field } from "./fields.ts";

// ---------- Signed webhooks ----------

/**
 * Signature = HMAC-SHA256(secret, "<timestamp>.<body>"), hex. The receiver recomputes it and also checks the
 * timestamp is recent, so a captured request cannot be replayed later.
 */
export function sign(secret: string, timestamp: number, body: string) {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

export function verify(secret: string, header: string, timestamp: number, body: string, now = Math.floor(Date.now() / 1000), toleranceSec = 300) {
  if (!Number.isInteger(timestamp) || Math.abs(now - timestamp) > toleranceSec) return false;
  const expected = Buffer.from(sign(secret, timestamp, body));
  const got = Buffer.from(header);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

/** IPv4/IPv6 addresses a webhook must never reach (the server's own network). */
export function isPrivateAddress(ip: string) {
  const v = ip.toLowerCase().replace(/^::ffff:/, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v)) {
    const [a, b] = v.split(".").map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
}

/**
 * Checks a webhook address the person typed. Only https in production; plain http to this computer is allowed
 * while developing, so the flow can be tested locally.
 */
export function checkWebhookUrl(raw: string, allowLocal: boolean): { url: string } | { error: string } {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return { error: "Enter a full address, like https://example.com/hooks/forms." }; }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.username || u.password) return { error: "Leave user names and passwords out of the address." };
  if (local && allowLocal && (u.protocol === "http:" || u.protocol === "https:")) return { url: u.toString() };
  if (u.protocol !== "https:") return { error: "The address must start with https://." };
  if (local || isPrivateAddress(u.hostname.replace(/^\[|\]$/g, ""))) return { error: "That address points to a private network." };
  return { url: u.toString() };
}

export function webhookBody(form: { id: string; title: string }, s: { number: number; created_at: Date | string; answers: Answers }, fields: Field[]) {
  return JSON.stringify({
    event: "submission.created",
    form: { id: form.id, title: form.title },
    submission: {
      number: s.number,
      created_at: new Date(s.created_at).toISOString(),
      answers: answerFields(fields).filter((f) => s.answers[f.id] !== undefined).map((f) => ({ id: f.id, question: f.label, value: s.answers[f.id] })),
    },
  });
}

// ---------- Notification email ----------

export function notificationEmail(form: { title: string }, s: { number: number; answers: Answers }, fields: Field[], link: string) {
  const lines = answerFields(fields).filter((f) => s.answers[f.id] !== undefined).map((f) => `${f.label}\n  ${display(s.answers[f.id])}`);
  return {
    subject: `New answer #${s.number} to “${form.title}”`,
    text: `${lines.join("\n\n")}\n\nSee all answers: ${link}`,
  };
}

export function validEmailList(raw: string): string[] | { error: string } {
  const list = raw.split(/[,;\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (list.length > 5) return { error: "Up to 5 addresses." };
  const bad = list.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (bad) return { error: `“${bad}” is not a valid email address.` };
  return [...new Set(list)];
}

// ---------- Data retention ----------

export const RETENTION_DAYS = [0, 30, 90, 180, 365] as const;
export const RETENTION_LABEL: Record<number, string> = { 0: "Keep answers until I delete them", 30: "Delete after 30 days", 90: "Delete after 90 days", 180: "Delete after 6 months", 365: "Delete after 1 year" };

/** Answers sent before this moment are deleted. null = keep forever. */
export function retentionCutoff(days: number, now: Date) {
  return days > 0 ? new Date(now.getTime() - days * 86400_000) : null;
}
