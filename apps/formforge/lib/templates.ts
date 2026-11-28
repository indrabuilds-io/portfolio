import type { Field } from "./fields.ts";

export type Template = { key: string; title: string; description: string; thankYou: string; fields: Field[] };

const f = (id: string, type: Field["type"], label: string, extra: Partial<Field> = {}): Field => ({
  id, type, label, help: "", required: false, options: [], ...extra,
});

export const TEMPLATES: Template[] = [
  {
    key: "job",
    title: "Job application",
    description: "Tell us about yourself and attach your CV. We reply to everyone within two weeks.",
    thankYou: "Thanks for applying! We'll be in touch within two weeks.",
    fields: [
      f("name", "short", "Full name", { required: true }),
      f("email", "email", "Email", { required: true }),
      f("role", "choice", "Which role?", { required: true, options: ["Frontend engineer", "Product designer", "Support specialist"] }),
      f("cv", "file", "Your CV", { required: true, help: "PDF or Word." }),
      f("portfolio", "short", "Link to your work (optional)", { showIf: { field: "role", op: "is_not", value: "Support specialist" } }),
      f("why", "long", "Why this role?"),
    ],
  },
  {
    key: "event",
    title: "Product day sign-up",
    description: "Join us in Berlin or online on 20 March. Three short steps.",
    thankYou: "Thanks! We'll email the details a week before.",
    fields: [
      f("p1", "page", "About you"),
      f("name", "short", "Full name", { required: true }),
      f("email", "email", "Email", { required: true }),
      f("attending", "choice", "How will you join?", { required: true, options: ["In person", "Online", "Can't make it"] }),
      f("p2", "page", "Your visit", { help: "Only for people coming to Berlin.", showIf: { field: "attending", op: "is", value: "In person" } }),
      f("diet", "multi", "Food needs", { options: ["Vegetarian", "Vegan", "Gluten-free", "None"] }),
      f("hotel", "yesno", "Do you need a hotel?", { required: true }),
      f("nights", "number", "How many nights?", { required: true, min: 1, max: 5, showIf: { field: "hotel", op: "is", value: "Yes" } }),
      f("p3", "page", "Last step"),
      f("reason", "choice", "What keeps you from coming?", { options: ["Date doesn't work", "Too far", "Not my topic", "Other"], showIf: { field: "attending", op: "is", value: "Can't make it" } }),
      f("recording", "yesno", "Shall we send you the recording?", { showIf: { field: "attending", op: "is_not", value: "In person" } }),
      f("topics", "long", "Anything you'd like us to cover?"),
    ],
  },
  {
    key: "feedback",
    title: "Customer feedback",
    description: "Two minutes to tell us how we did. Every answer is read by the team.",
    thankYou: "Thank you! Your feedback helps us get better every week.",
    fields: [
      f("rating", "rating", "How happy are you with us overall?", { required: true }),
      f("area", "choice", "What did you mostly use?", { required: true, options: ["Online shop", "Mobile app", "Support chat", "In-store pickup"] }),
      f("liked", "multi", "What did you like?", { options: ["Fast delivery", "Prices", "Product quality", "Friendly support", "Easy returns"] }),
      f("recommend", "yesno", "Would you recommend us to a friend?", { required: true }),
      f("improve", "long", "What should we improve?", { help: "Be as honest as you like." }),
      f("email", "email", "Email (if you want a reply)"),
    ],
  },
  {
    key: "webinar",
    title: "Webinar sign-up",
    description: "Live session: “Shipping faster with small teams”. 45 minutes plus questions.",
    thankYou: "You're in! The joining link will arrive by email the day before.",
    fields: [
      f("name", "short", "Full name", { required: true }),
      f("email", "email", "Work email", { required: true }),
      f("role", "choice", "Your role", { required: true, options: ["Engineer", "Designer", "Product manager", "Founder", "Other"] }),
      f("team", "number", "How many people are in your team?", { min: 1, max: 10000 }),
      f("session", "choice", "Which session?", { required: true, options: ["Tuesday 10:00 UTC", "Thursday 17:00 UTC"] }),
      f("question", "long", "A question for the speakers (optional)"),
    ],
  },
  {
    key: "contact",
    title: "Contact us",
    description: "Send us a message and we'll reply within one working day.",
    thankYou: "Thanks for getting in touch. We'll reply soon.",
    fields: [
      f("name", "short", "Your name", { required: true }),
      f("email", "email", "Email", { required: true }),
      f("topic", "choice", "Topic", { options: ["Sales", "Support", "Partnerships", "Press"] }),
      f("message", "long", "Message", { required: true }),
    ],
  },
  {
    key: "rsvp",
    title: "Team offsite RSVP",
    description: "Lisbon, 12–14 March. Please answer by Friday.",
    thankYou: "Got it, thanks! Details follow next week.",
    fields: [
      f("name", "short", "Name", { required: true }),
      f("coming", "yesno", "Are you coming?", { required: true }),
      f("arrive", "date", "Arrival date"),
      f("diet", "multi", "Food needs", { options: ["Vegetarian", "Vegan", "Gluten-free", "No pork", "None"] }),
    ],
  },
];

export const BLANK: Template = {
  key: "blank",
  title: "Untitled form",
  description: "",
  thankYou: "Thanks! Your answers were sent.",
  fields: [f("q1", "short", "Your name", { required: true })],
};
