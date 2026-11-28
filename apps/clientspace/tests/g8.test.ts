import { describe, expect, it } from "vitest";
import { KITS, brandName, canSee, isKit, logoError, setupSteps, welcomeNote } from "../lib/g8-rules.ts";

describe("G8 rules", () => {
  it("restricted clients: owners/admins and assigned people only", () => {
    expect(canSee("owner", true, false)).toBe(true);
    expect(canSee("admin", true, false)).toBe(true);
    expect(canSee("member", true, false)).toBe(false);
    expect(canSee("member", true, true)).toBe(true);
    expect(canSee("viewer", false, false)).toBe(true);
  });
  it("setup steps follow the data; next is the first open step", () => {
    const s = setupSteps({ projects: 1, milestones: 0, requests: 0, accessSet: true, linkShared: false, welcomed: false });
    expect(s.steps.map((x) => x.done)).toEqual([false, true, false, false]); // a project with nothing in it is not a start
    expect(s.next).toBe("project");
    expect(setupSteps({ projects: 1, milestones: 5, requests: 0, accessSet: true, linkShared: true, welcomed: true })).toMatchObject({ done: 4, next: null });
  });
  it("kits, brand name, logo limits, welcome note", () => {
    expect(isKit("website")).toBe(true);
    expect(isKit("__proto__")).toBe(false);
    expect(KITS.blank!.milestones).toEqual([]);
    expect(brandName(null, "Acme")).toBe("Acme");
    expect(brandName({ agency_name: "  " }, "Acme")).toBe("Acme");
    expect(brandName({ agency_name: "Studio Nine" }, "Acme")).toBe("Studio Nine");
    expect(logoError("image/svg+xml", 10)).toMatch(/PNG, JPEG or WebP/);
    expect(logoError(null, 10)).toMatch(/PNG/);
    expect(logoError("image/png", 400 * 1024)).toMatch(/300 KB/);
    expect(logoError("image/webp", 1000)).toBeNull();
    const n = welcomeNote("Hannah Lee", "Studio Nine", "Sam", "https://x/portal/abc", false);
    expect(n).toMatch(/^Hi Hannah,/);
    expect(n).toContain("see work as it is ready");
    expect(n).toContain("https://x/portal/abc");
  });
});
