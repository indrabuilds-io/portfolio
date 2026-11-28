import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, codeAt, otpauthUrl, verifyCode } from "../src/totp.ts";

// RFC 6238 appendix B, SHA-1 secret "12345678901234567890" (8-digit reference codes).
const SECRET = Buffer.from("12345678901234567890");
describe("one-time codes", () => {
  it("matches the RFC 6238 test vectors", () => {
    expect(codeAt(SECRET, Math.floor(59 / 30), 8)).toBe("94287082");
    expect(codeAt(SECRET, Math.floor(1111111109 / 30), 8)).toBe("07081804");
    expect(codeAt(SECRET, Math.floor(1234567890 / 30), 8)).toBe("89005924");
    expect(codeAt(SECRET, Math.floor(20000000000 / 30), 8)).toBe("65353130");
  });
  it("round-trips base32", () => {
    expect(base32Encode(SECRET)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode("gezd gnbv gy3t qojq gezd gnbv gy3t qojq")).toEqual(SECRET);
  });
  it("accepts the current and neighbouring step only", () => {
    const b32 = base32Encode(SECRET), t = 1_700_000_000_000, step = Math.floor(t / 30_000);
    expect(verifyCode(b32, codeAt(SECRET, step), t)).toBe(true);
    expect(verifyCode(b32, codeAt(SECRET, step - 1), t)).toBe(true);
    expect(verifyCode(b32, codeAt(SECRET, step + 3), t)).toBe(false);
    expect(verifyCode(b32, "12a456", t)).toBe(false);
  });
  it("builds an authenticator link", () => {
    expect(otpauthUrl("ABC", "DocuDesk", "a@b.co")).toBe("otpauth://totp/DocuDesk%3Aa%40b.co?secret=ABC&issuer=DocuDesk&algorithm=SHA1&digits=6&period=30");
  });
});

import { canEdit, canManage, teamChange } from "../src/roles.ts";
describe("team roles", () => {
  it("viewers cannot edit, members cannot manage", () => {
    expect(canEdit("viewer")).toBe(false);
    expect(canEdit("member")).toBe(true);
    expect(canManage("member")).toBe(false);
    expect(canManage("admin")).toBe(true);
  });
  it("protects owners and the last owner", () => {
    expect(teamChange({ actor: "member", actorIsTarget: false, target: "viewer", next: "member", owners: 1 })).toMatch(/Only owners and admins/);
    expect(teamChange({ actor: "admin", actorIsTarget: false, target: "owner", next: "member", owners: 2 })).toMatch(/Only an owner/);
    expect(teamChange({ actor: "admin", actorIsTarget: false, target: "member", next: "owner", owners: 1 })).toMatch(/Only an owner/);
    expect(teamChange({ actor: "owner", actorIsTarget: true, target: "owner", next: "admin", owners: 1 })).toMatch(/at least one owner/);
    expect(teamChange({ actor: "owner", actorIsTarget: true, target: "owner", next: "admin", owners: 2 })).toBeNull();
    expect(teamChange({ actor: "owner", actorIsTarget: true, target: "owner", next: null, owners: 2 })).toMatch(/cannot remove yourself/);
    expect(teamChange({ actor: "admin", actorIsTarget: false, target: "viewer", next: null, owners: 1 })).toBeNull();
  });
});

import { clean } from "../src/log.ts";
describe("structured logs", () => {
  it("hide secrets and flatten errors", () => {
    expect(clean({ password: "x", sessionToken: "y", user: "u1", err: new Error("boom") })).toEqual({ password: "[hidden]", sessionToken: "[hidden]", user: "u1", err: "boom" });
  });
});
