import { describe, expect, it } from "vitest";
import { classify, cleanPageUrl, handoff, parseEvidence, redact, troubleshoot, validTemplate } from "../lib/g13-rules.ts";

describe("page URL", () => {
  it("keeps http(s), drops credentials, fragments and secret query values", () => {
    expect(cleanPageUrl("https://bob:pw@shop.example/cart?item=3&token=abc#top")).toEqual({ url: "https://shop.example/cart?item=3&token=REDACTED" });
    expect(cleanPageUrl("shop.example/checkout")).toEqual({ url: "https://shop.example/checkout" });
    expect(cleanPageUrl("javascript:alert(1)")).toMatchObject({ error: expect.stringContaining("http") });
    expect(cleanPageUrl("")).toEqual({ url: "" });
  });
});

describe("secrets in pasted logs", () => {
  it("removes auth headers, cookies, bearer tokens, JWTs, keys and passwords", () => {
    const r = redact([
      "Authorization: Bearer abc.def.ghi123456",
      "cookie: session=xyz; theme=dark",
      "fetch failed with Bearer 9f8e7d6c5b4a3210",
      "token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl",
      "key sk-ant-abcdefghijklmnop",
      'body {"password":"hunter2","email":"a@b.co"}',
      "GET /api/me?api_key=12345678 500",
    ].join("\n"));
    expect(r.text).not.toMatch(/abc\.def|session=xyz|9f8e7d6c|eyJhbGci|sk-ant-abc|hunter2|12345678/);
    expect(r.text).toContain("a@b.co");
    expect(r.removed).toBeGreaterThanOrEqual(6);
  });
});

const CONSOLE = `Uncaught TypeError: Cannot read properties of undefined (reading 'total') at cart.js:12
Uncaught TypeError: Cannot read properties of undefined (reading 'total') at cart.js:12
Warning: Each child in a list should have a unique "key" prop.
Failed to load resource: the server responded with a status of 500 () https://shop.example/api/checkout`;
const NETWORK = "POST https://shop.example/api/checkout 500 Internal Server Error\nGET /api/user 200\nGET /api/avatar.png 404";

describe("evidence", () => {
  it("counts repeated errors, keeps failed requests only, skips warnings", () => {
    const ev = parseEvidence(CONSOLE, NETWORK);
    expect(ev.errors).toEqual([{ message: "Uncaught TypeError: Cannot read properties of undefined (reading 'total')", count: 2 }, expect.objectContaining({ message: expect.stringContaining("status of 500") })]);
    expect(ev.warnings).toBe(1);
    expect(ev.requests).toEqual([
      { method: "POST", path: "shop.example/api/checkout", status: 500 },
      { method: "GET", path: "/api/avatar.png", status: 404 },
      { method: "GET", path: "shop.example/api/checkout", status: 500 },
    ]);
  });
});

it("reads Chrome's own format, address first", () => {
  const ev = parseEvidence("https://cdn.example/app.4f2.js:1  Failed to load resource: the server responded with a status of 404 (Not Found)", "");
  expect(ev.requests).toEqual([{ method: "GET", path: "cdn.example/app.4f2.js", status: 404 }]);
});

describe("classification and troubleshooting", () => {
  it("a 500 on checkout is a blocker labelled payments + api, with reasons", () => {
    const ev = parseEvidence(CONSOLE, NETWORK);
    const c = classify("Pay button spins and nothing happens", ev);
    expect(c.severity).toBe("blocker");
    expect(c.why).toContain("500");
    expect(c.labels.map((l) => l.label)).toEqual(expect.arrayContaining(["payments", "api"]));
  });
  it("a typo with no evidence is trivial; a workaround makes it minor", () => {
    expect(classify("Typo on the pricing page", parseEvidence("", "")).severity).toBe("trivial");
    expect(classify("Export sometimes fails, retry works as a workaround", parseEvidence("", "")).severity).toBe("minor");
  });
  it("gives concrete checks from the evidence", () => {
    const h = troubleshoot("", parseEvidence(CONSOLE + "\nAccess to fetch has been blocked by CORS policy", NETWORK + "\nGET /api/me 401"));
    expect(h.map((x) => x.title)).toEqual(expect.arrayContaining(["CORS blocked a request", "Code used a value that was missing", "500 on shop.example/api/checkout", "401 on /api/me", "404 on /api/avatar.png"]));
    expect(troubleshoot("it does not work", parseEvidence("", ""))[0]!.title).toBe("No technical evidence yet");
  });
});

describe("developer handoff", () => {
  it("is Markdown with only the report's facts and says what is missing", () => {
    const ev = parseEvidence(CONSOLE, NETWORK);
    const md = handoff({ ref: "WEB-12", title: "Checkout fails", severity: "blocker", priority: "critical", status: "New", labels: ["payments"], project: "Web shop",
      pageUrl: "https://shop.example/checkout", environment: "Chrome 131", description: "Pay button spins.", steps: "", expected: "Order placed", actual: "",
      foundIn: "2.4.0", regression: true, files: [{ name: "shot.png" }], link: "https://bugboard.example/app/b/WEB-12" }, ev, troubleshoot("", ev));
    expect(md).toContain("## WEB-12: Checkout fails");
    expect(md).toContain("**Severity:** Blocker · **Priority:** critical · **Status:** New · **Labels:** payments · **Regression**");
    expect(md).toContain("### Steps to reproduce\n_Not given yet._");
    expect(md).toContain("- Network: `POST shop.example/api/checkout` → 500");
    expect(md).toContain("### Check first");
    expect(md).toContain("- shot.png");
  });
});

it("templates need a name and steps", () => {
  expect(validTemplate({ name: " ", steps: "1", expected: "", actual: "", environment: "" })).toMatchObject({ error: expect.any(String) });
  expect(validTemplate({ name: "Checkout", steps: "1. Add item\n2. Pay", expected: "Paid", actual: "", environment: "" })).toMatchObject({ name: "Checkout" });
});
