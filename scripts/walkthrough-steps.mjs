// Captions and screens for scripts/make-walkthrough-video.mjs.
// Text copied from apps/home/lib/products.ts (short + signature); screens follow scripts/make-tour-shots.mjs.
export const PRODUCTS = {
  docudesk: {
    name: "DocuDesk",
    short: "A document hub that reads PDFs and Word files, searches inside them and answers questions with the page it found the answer on.",
    signature: { name: "Answers with sources", text: "Questions are answered from your own files, and every answer cites the document and page it came from." },
  },
  helpdesk: {
    name: "HelpDesk Lite",
    short: "A shared support inbox with customer history, a public help centre, reply drafts an agent reviews, and escalation of tickets that wait too long.",
    signature: { name: "Resolution assistant", text: "Each ticket gets a summary, category and priority advice, similar solved tickets and a reply draft — nothing is sent without the agent." },
  },
  teamboard: {
    name: "TeamBoard",
    short: "Projects as a board, list, calendar or timeline, with dependencies, milestones and a personal “what should I do next” list that explains itself.",
    signature: { name: "My Next Best Action", text: "Open tasks ranked for each person with the reasons spelled out: late, due soon, priority, blocks others, already started." },
  },
  outreachos: {
    name: "OutreachOS",
    short: "A remote job search run on evidence: who can apply from India, how well each job matches with live projects as proof, and a pipeline with drafts you approve.",
    signature: { name: "Eligibility with evidence", text: "Every “can apply from India” answer quotes the sentence it is based on; unclear posts say so instead of guessing." },
  },
};

export const TOUR_STEPS = {
  docudesk: ["/app/ask", "first:/app/doc/", "/app/activity"],
  helpdesk: ["/app/overview", "/app/kb", "/app/customers"],
  teamboard: ["/app/dashboard", "/app/next", "/app/my"],
  outreachos: ["/app/pipeline", "/app/companies", "/app/contacts"],
};

// Something to do on a screen before moving on (the text of a button or chip to click).
export const ACTIONS = {
  docudesk: { "/app/ask": "How many vacation days do employees get?" },
};
