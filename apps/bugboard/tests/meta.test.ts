import { describe, expect, it } from "vitest";
import { compareVersions, isRegressionOnReopen, labelHue, parseLabels, releaseNotes, upcomingRelease, validVersion } from "../lib/meta.ts";

describe("labels", () => {
  it("normalises, removes repeats, and refuses odd ones", () => {
    expect(parseLabels("Checkout, Mobile layout ,checkout,, ")).toEqual(["checkout", "mobile-layout"]);
    expect(parseLabels("ok, <script>")).toMatchObject({ error: expect.stringContaining("“<script>” is not a valid label") });
    expect(parseLabels("a,b,c,d,e,f,g,h,i")).toMatchObject({ error: "Up to 8 labels per bug." });
    expect(labelHue("checkout")).toBe(labelHue("checkout"));
  });
});

describe("releases", () => {
  it("compares versions number by number", () => {
    const list = ["2.10.0", "2.9.3", "v2.4", "2.5.0-beta", "2.5.0"].sort(compareVersions);
    expect(list).toEqual(["v2.4", "2.5.0-beta", "2.5.0", "2.9.3", "2.10.0"]);
    expect(validVersion("3.2.1")).toBe(true);
    expect(validVersion("next week")).toBe(false);
  });
  it("finds the release a fix will ship in", () => {
    const r = [
      { id: "a", project_id: "p", version: "2.4.0", released_on: "2026-11-10" },
      { id: "c", project_id: "p", version: "2.6.0", released_on: null },
      { id: "b", project_id: "p", version: "2.5.0", released_on: null },
      { id: "x", project_id: "q", version: "1.0.0", released_on: null },
    ];
    expect(upcomingRelease(r, "p", "2026-11-24")?.id).toBe("b");
    expect(upcomingRelease(r.slice(0, 1), "p", "2026-11-24")).toBeNull();
  });
});

describe("regressions", () => {
  it("only a verified, shipped fix that breaks again is a regression", () => {
    expect(isRegressionOnReopen({ status: "closed", resolution: "fixed", fixed_in: "r1" }, true)).toBe(true);
    expect(isRegressionOnReopen({ status: "closed", resolution: "fixed", fixed_in: "r1" }, false)).toBe(false); // release not shipped yet
    expect(isRegressionOnReopen({ status: "fixed", resolution: null, fixed_in: "r1" }, true)).toBe(false); // the fix was never confirmed
    expect(isRegressionOnReopen({ status: "closed", resolution: "fixed", fixed_in: null }, true)).toBe(false);
    expect(isRegressionOnReopen({ status: "closed", resolution: "wont_fix", fixed_in: "r1" }, true)).toBe(false);
  });
  it("release notes list fixes and new problems, worst first", () => {
    const b = (ref: string, o: object) => ({ ref, title: ref, severity: "minor" as const, fixed_in: null, found_in: null, regression: false, status: "new", resolution: null, ...o });
    const n = releaseNotes([
      b("W-1", { fixed_in: "r", status: "closed", resolution: "fixed" }),
      b("W-2", { fixed_in: "r", severity: "blocker", status: "fixed" }),
      b("W-3", { found_in: "r", regression: true }),
      b("W-4", { found_in: "other" }),
    ], "r");
    expect(n.fixed.map((x) => x.ref)).toEqual(["W-2", "W-1"]);
    expect(n).toMatchObject({ verified: 1, stillOpen: 1, regressions: 1 });
    expect(n.found.map((x) => x.ref)).toEqual(["W-3"]);
  });
});
