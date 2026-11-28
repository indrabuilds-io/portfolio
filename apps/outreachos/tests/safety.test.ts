import { describe, expect, it } from "vitest";
import { htmlToText, listingWarnings, parseFeed, splitFeedTitle } from "../lib/safety.ts";

const SCAM = `Data Entry Specialist
Earn $2,000 per week from home, no experience needed!
A $99 training fee is required before you start. Payment is made in USDT crypto.
Message our HR team on Telegram only: @hr_global. Send your bank account details to get set up.
Limited spots available, act now. Contact jobs.globalremote@gmail.com.`;

describe("listing warnings", () => {
  it("flags the classic signs and quotes the sentence", () => {
    const w = listingWarnings({ company: "Global Remote Solutions", description: SCAM });
    expect(w.map((x) => x.title)).toEqual([
      "Asks you to pay", "Pay in crypto or gift cards", "Contact only through a chat app", "Asks for private details early",
      "Pay that sounds too good", "Pressure to hurry", "Personal email address for hiring",
    ]);
    expect(w[0]).toEqual({ level: "high", title: "Asks you to pay", evidence: "A $99 training fee is required before you start." });
  });

  it("stays quiet on a normal posting", () => {
    expect(listingWarnings({ company: "Brightwave", description: "We hire anywhere in the world as full-time contractors. You have 2+ years of experience with TypeScript and React. Send your portfolio via our careers page." })).toEqual([]);
  });

  it("notes a missing company and a posting with almost no detail", () => {
    expect(listingWarnings({ company: "", description: "Work from home. Good pay." }).map((x) => x.title)).toEqual(["Company not named", "Very little detail"]);
  });
});

describe("feed files", () => {
  it("reads RSS items with CDATA, HTML and entities", () => {
    const xml = `<?xml version="1.0"?><rss><channel><title>Board</title>
      <item><title>Frontend Engineer at Quillstack</title><link>https://jobs.example.com/1?a=1&amp;b=2</link>
        <description><![CDATA[<p>Remote, <b>worldwide</b>.</p><ul><li>React</li><li>TypeScript</li></ul><script>alert(1)</script>]]></description>
        <pubDate>Mon, 23 Nov 2026 10:00:00 GMT</pubDate></item>
      <item><title></title></item>
    </channel></rss>`;
    const items = parseFeed(xml);
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual({
      title: "Frontend Engineer at Quillstack", link: "https://jobs.example.com/1?a=1&b=2",
      description: "Remote, worldwide.\n- React\n- TypeScript", published: "2026-11-23",
    });
  });

  it("reads Atom entries and refuses inline DTD tricks", () => {
    const atom = `<feed><entry><title>Orbitly: Backend Engineer</title><link href="https://x.example/2"/><summary>Go &amp; Postgres</summary><updated>2026-11-20T00:00:00Z</updated></entry></feed>`;
    expect(parseFeed(atom)[0]).toMatchObject({ title: "Orbitly: Backend Engineer", link: "https://x.example/2", description: "Go & Postgres" });
    expect(parseFeed(`<!DOCTYPE x [<!ENTITY a "b">]><rss><item><title>x</title></item></rss>`)).toEqual([]);
  });

  it("splits common title styles", () => {
    expect(splitFeedTitle("Frontend Engineer at Quillstack")).toEqual({ title: "Frontend Engineer", company: "Quillstack" });
    expect(splitFeedTitle("Orbitly: Backend Engineer")).toEqual({ title: "Backend Engineer", company: "Orbitly" });
    expect(splitFeedTitle("Designer — Lumenly")).toEqual({ title: "Designer", company: "Lumenly" });
    expect(splitFeedTitle("Just a title").company).toBe("");
    // Feeds often send HTML escaped as entities: it is decoded, then the tags are removed.
    expect(htmlToText("&lt;p&gt;Hi&amp;nbsp;there&lt;/p&gt;")).toBe("Hi there");
  });
});
