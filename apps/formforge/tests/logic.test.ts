import { describe, expect, it } from "vitest";
import { checkAnswers, checkDesign, describeCondition, looseAnswers, pagesOf, visibleIds, type Field } from "../lib/fields.ts";

const q = (id: string, type: Field["type"], label: string, extra: Partial<Field> = {}): Field => ({ id, type, label, help: "", required: false, options: [], ...extra });

// Event sign-up: three steps; the "Your visit" page only for people coming in person.
const EVENT: Field[] = [
  q("p1", "page", "About you"),
  q("name", "short", "Name", { required: true }),
  q("attending", "choice", "How will you join?", { required: true, options: ["In person", "Online", "Can't make it"] }),
  q("p2", "page", "Your visit", { showIf: { field: "attending", op: "is", value: "In person" } }),
  q("hotel", "yesno", "Do you need a hotel?", { required: true }),
  q("nights", "number", "How many nights?", { required: true, min: 1, max: 5, showIf: { field: "hotel", op: "is", value: "Yes" } }),
  q("p3", "page", "Before you go"),
  q("reason", "choice", "Why can't you come?", { required: true, options: ["Busy", "Too far", "Other"], showIf: { field: "attending", op: "is", value: "Can't make it" } }),
  q("topics", "long", "Anything we should cover?"),
];

describe("design checks for rules and pages", () => {
  it("accepts a valid adaptive form", () => {
    expect(checkDesign(EVENT)).toEqual({ fields: EVENT });
  });
  it("refuses rules that point forward, use pages, or do not fit the question", () => {
    expect(checkDesign([q("a", "short", "A", { showIf: { field: "b", op: "answered", value: "" } }), q("b", "short", "B")]))
      .toEqual({ error: "Question 1 (“A”): the rule must use a question that comes before it." });
    expect(checkDesign([q("c", "choice", "C", { options: ["x", "y"] }), q("d", "short", "D", { showIf: { field: "c", op: "is", value: "z" } })]))
      .toEqual({ error: "Question 2 (“D”): choose one of the options of “C”." });
    expect(checkDesign([q("r", "rating", "R"), q("d", "short", "D", { showIf: { field: "r", op: "is", value: "3" } })]))
      .toEqual({ error: "Question 2 (“D”): that rule does not fit the question “R”." });
    expect(checkDesign([q("a", "short", "A"), q("p", "page", "Empty")])).toEqual({ error: "Page “Empty” has no questions." });
    expect(checkDesign([q("p", "page", "Only a page")])).toEqual({ error: "Page “Only a page” has no questions." });
  });
});

describe("what a person sees", () => {
  it("shows the visit page only to people coming in person, and nights only with a hotel", () => {
    const online = visibleIds(EVENT, { name: "Ana", attending: "Online" });
    expect([...online]).toEqual(["p1", "name", "attending", "p3", "topics"]);
    const inPerson = visibleIds(EVENT, { name: "Ben", attending: "In person", hotel: "Yes" });
    expect([...inPerson]).toEqual(["p1", "name", "attending", "p2", "hotel", "nights", "p3", "topics"]);
  });
  it("ignores answers to questions that became hidden", () => {
    // Said "Yes" to a hotel, then switched to Online: the hotel answer no longer unlocks "nights".
    expect(visibleIds(EVENT, { attending: "Online", hotel: "Yes" }).has("nights")).toBe(false);
  });
  it("splits into steps", () => {
    expect(pagesOf(EVENT).map((p) => [p.title, p.fields.map((f) => f.id)])).toEqual([
      ["About you", ["name", "attending"]], ["Your visit", ["hotel", "nights"]], ["Before you go", ["reason", "topics"]],
    ]);
    expect(pagesOf([q("a", "short", "A")]).map((p) => p.fields.length)).toEqual([1]);
  });
  it("reads values loosely while typing", () => {
    expect(looseAnswers(EVENT, { nights: ["2"], attending: ["Online"], topics: [" "] })).toEqual({ nights: 2, attending: "Online" });
  });
});

describe("server answers follow the same rules", () => {
  it("does not require or save hidden questions", () => {
    const r = checkAnswers(EVENT, { name: ["Ana"], attending: ["Online"], hotel: ["Yes"], nights: ["9"] });
    expect(r).toEqual({ answers: { name: "Ana", attending: "Online" } });
  });
  it("requires what is shown", () => {
    expect(checkAnswers(EVENT, { name: ["Ben"], attending: ["In person"], hotel: ["Yes"] })).toEqual({ errors: { nights: "This question is required." } });
    expect(checkAnswers(EVENT, { name: ["Cy"], attending: ["Can't make it"] })).toEqual({ errors: { reason: "Please choose one." } });
  });
  it("describes a rule in words", () => {
    expect(describeCondition(EVENT[5]!.showIf!, EVENT)).toBe("Shown if “Do you need a hotel?” is Yes");
  });
});
