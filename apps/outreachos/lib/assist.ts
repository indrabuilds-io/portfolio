/**
 * Application help: cover letter and message drafts, a claims check, reply sorting, interview questions,
 * and offer comparison. Free, built-in, pure, unit tested.
 * Rules from the plan: never invent experience or results; drafts are never sent; the person approves everything.
 */
import { SKILLS } from "./job-parse.ts";
import type { Match } from "./match.ts";

type Profile = { name: string; headline: string; years_experience: string | null; github_url: string; portfolio_url: string };
type Job = { title: string; company: string };

/** Only matched skills that have a level; projects only where they prove one of those skills. */
function facts(m: Match) {
  const have = m.rows.filter((r) => r.level && r.level !== "learning");
  const proven = have.filter((r) => r.proof.length);
  const projects = [...new Map(proven.flatMap((r) => r.proof).map((p) => [p.name, p])).values()].slice(0, 3);
  return { have, proven, projects };
}

/** "Full-stack developer · Next.js, …" → "a full-stack developer" (first part only, with a/an). */
function role(headline: string) {
  const h = headline.split(/[·|—]/)[0]!.trim().replace(/^(a|an|i am|i'm)\s+/i, "");
  if (!h) return "";
  const word = /^[A-Z]{2,}/.test(h) ? h : h[0]!.toLowerCase() + h.slice(1);
  return `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export function coverLetter(p: Profile, job: Job, m: Match) {
  const { have, proven, projects } = facts(m);
  const first = p.name.split(" ")[0] || p.name;
  const lines = [`Dear ${job.company} hiring team,`, ""];
  lines.push(`I'm applying for the ${job.title} role.${role(p.headline) ? ` I'm ${role(p.headline)}.` : ""}`);
  if (proven.length) {
    lines.push("", `The role asks for ${list(proven.slice(0, 4).map((r) => r.skill))}. You can see that work live:`);
    for (const pr of projects) {
      const skills = proven.filter((r) => r.proof.some((x) => x.name === pr.name)).map((r) => r.skill).slice(0, 4);
      lines.push(`- ${pr.name}${pr.live_url ? ` (${pr.live_url})` : ""}: built with ${list(skills)}.`);
    }
  } else if (have.length) {
    lines.push("", `I work with ${list(have.slice(0, 4).map((r) => r.skill))}.`);
  }
  const missing = m.missing.filter((r) => r.need === "required").map((r) => r.skill);
  if (missing.length) lines.push("", `I haven't used ${list(missing.slice(0, 3))} in a project yet, and I'm happy to talk about how quickly I can pick ${missing.length === 1 ? "it" : "them"} up.`);
  if (p.portfolio_url || p.github_url) lines.push("", `More: ${[p.portfolio_url, p.github_url].filter(Boolean).join(" · ")}`);
  lines.push("", "Thank you for your time,", first);
  return lines.join("\n");
}

export function shortMessage(p: Profile, job: Job, m: Match) {
  const { proven, projects } = facts(m);
  const first = p.name.split(" ")[0] || p.name;
  const proof = projects[0];
  return [
    `Hi, I saw the ${job.title} role at ${job.company}.`,
    proven.length ? `I build with ${list(proven.slice(0, 3).map((r) => r.skill))}${proof?.live_url ? `, for example ${proof.name} (${proof.live_url})` : ""}.` : "",
    "Would you be open to a short chat about the role?",
    `Thanks, ${first}`,
  ].filter(Boolean).join(" ");
}

/**
 * Claims check before approving a draft: flags skills mentioned that are not in the profile, project names that
 * are not in the profile, and numbers or results that cannot be checked ("increased sales by 40%").
 */
export function checkClaims(text: string, skills: string[], projects: string[]) {
  const mine = new Set(skills.map((s) => s.toLowerCase()));
  const warnings: string[] = [];
  for (const [name, re] of SKILLS) {
    if (re.test(text) && !mine.has(name.toLowerCase())) {
      // Allowed when the draft itself says it has not used the skill yet.
      const sentence = text.split(/(?<=[.!?\n])/).find((s) => re.test(s)) ?? "";
      if (!/\b(haven'?t|have not|not yet|learning|happy to learn|pick (it|them) up)\b/i.test(sentence)) warnings.push(`Mentions ${name}, which is not in your skills.`);
    }
  }
  const known = new Set(projects.map((p) => p.toLowerCase()));
  for (const m of text.matchAll(/\b(?:built|created|launched|shipped)\s+([A-Z][\w]+(?:\s[A-Z][\w]+)?)/g)) {
    if (!known.has(m[1]!.toLowerCase())) warnings.push(`“${m[1]}” is not one of your projects.`);
  }
  if (/\b\d+\s?%|\b\d+x\b|\b\d{2,}[,\d]*\s+(users|customers|clients|downloads)\b/i.test(text)) warnings.push("Has numbers or results. Keep them only if you can show proof.");
  return [...new Set(warnings)];
}

// ---------- Replies ----------

export type ReplyKind = "interview" | "rejection" | "offer" | "info_request" | "auto_reply" | "other";
export const REPLY_LABEL: Record<ReplyKind, string> = {
  interview: "Interview invitation", rejection: "Rejection", offer: "Offer", info_request: "Asks for information", auto_reply: "Automatic reply", other: "Other",
};

const REPLY_RULES: [ReplyKind, RegExp][] = [
  ["offer", /\b(pleased to offer|offer letter|extend (you )?an offer|formal offer|compensation package)\b/i],
  ["rejection", /\b(not (be )?moving forward|decided to (move|go|proceed) (forward )?with other|not (been )?selected|unfortunately|regret to inform|position has been filled|will not be progressing)\b/i],
  ["interview", /\b(schedule (a|an|the) (call|chat|interview|time)|invite you to (an? )?(interview|call)|book a (time|slot)|calendly|availability for (a|an) (call|interview)|next round|technical interview|meet the team)\b/i],
  ["info_request", /\b(could you (please )?(send|share|provide)|please (send|share|provide)|we need (your|a)|salary expectations?|notice period|portfolio link|work samples?|right to work)\b/i],
  ["auto_reply", /\b(we (have )?received your application|thank you for applying|this is an automated|do not reply|application has been received)\b/i],
];

/** Sorts a pasted reply, quoting the sentence that decided it, and suggests the next step (the person decides). */
export function classifyReply(text: string, company = "the company") {
  const sentences = text.replace(/\r\n/g, "\n").split(/\n+|(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  for (const [kind, re] of REPLY_RULES) {
    const s = sentences.find((x) => re.test(x));
    if (s) return { kind, evidence: s, ...NEXT[kind](company) };
  }
  return { kind: "other" as ReplyKind, evidence: "", ...NEXT.other(company) };
}

const NEXT: Record<ReplyKind, (c: string) => { next: string; stage: string | null; reminder: { text: string; days: number } | null }> = {
  interview: (c) => ({ next: "Reply with two or three times that work for you, in their time zone.", stage: "interview", reminder: { text: `Reply to ${c} with interview times`, days: 0 } }),
  rejection: (_c) => ({ next: "Thank them briefly and ask if they can share any feedback.", stage: "rejected", reminder: null }),
  offer: (c) => ({ next: "Add the offer details and compare before you answer. Ask questions first.", stage: "offer", reminder: { text: `Answer ${c} about the offer`, days: 2 } }),
  info_request: (c) => ({ next: "Send what they asked for. Share salary expectations only when you are ready.", stage: null, reminder: { text: `Send ${c} the information they asked for`, days: 1 } }),
  auto_reply: (_c) => ({ next: "Nothing to do yet. Keep the follow-up reminder.", stage: null, reminder: null }),
  other: (_c) => ({ next: "Read it and decide the next step yourself.", stage: null, reminder: null }),
};

// ---------- Interview prep ----------

export function interviewQuestions(job: { title: string; company: string; seniority: string }, m: Match) {
  const proven = m.rows.filter((r) => r.level && r.proof.length);
  const projects = [...new Map(proven.flatMap((r) => r.proof).map((p) => [p.name, p])).values()].slice(0, 3);
  const q: { group: string; text: string }[] = [];
  for (const p of projects) {
    const used = proven.filter((r) => r.proof.some((x) => x.name === p.name)).map((r) => r.skill).slice(0, 3);
    q.push({ group: "Your projects", text: `Walk me through ${p.name}. Why did you choose ${list(used)}, and what would you change?` });
  }
  if (projects[0]) q.push({ group: "Your projects", text: `What was the hardest bug in ${projects[0].name}, and how did you find it?` });
  for (const r of m.rows.filter((x) => x.need === "required").slice(0, 4)) {
    q.push({ group: "Skills in the job", text: r.level ? `How have you used ${r.skill} in production code? Give one concrete example.` : `This role uses ${r.skill}. How would you get productive with it in your first month?` });
  }
  if (["senior", "lead"].includes(job.seniority) || m.rows.some((r) => ["PostgreSQL", "Node.js", "AWS", "Kubernetes"].includes(r.skill)))
    q.push({ group: "System design", text: `How would you design the backend for a feature ${job.company} ships, so it stays fast with 10× more users?` });
  for (const t of [
    "Tell me about a time you disagreed with a technical decision. What happened?",
    "How do you work with a team in a different time zone?",
    `Why ${job.company}, and why this ${job.title} role?`,
  ]) q.push({ group: "Behavioural", text: t });
  return q;
}

// ---------- Offers ----------

export type Offer = {
  job_id: string; title: string; company: string; amount: number | null; currency: string; period: "year" | "month" | "hour";
  contract: "employee" | "contractor" | "unknown"; hours: string; leave_days: number | null; benefits: string; deadline: string | null;
};

/** Yearly amount in the offer's own currency (hourly assumes 40 h × 52 weeks, shown as an estimate). */
export function yearly(o: Pick<Offer, "amount" | "period">) {
  if (o.amount === null) return null;
  return o.period === "year" ? o.amount : o.period === "month" ? o.amount * 12 : o.amount * 40 * 52;
}

/** Questions worth asking before answering an offer: one for each thing the offer leaves unclear. */
export function offerQuestions(o: Offer) {
  const q: string[] = [];
  if (o.amount === null) q.push("What is the exact pay, and is it before or after tax?");
  if (o.contract === "unknown") q.push("Is this an employment contract or a contractor agreement?");
  if (o.contract === "contractor") q.push("How are payments made to India (currency, transfer fees, invoice schedule)?");
  if (o.leave_days === null) q.push("How many days of paid leave are included, and which public holidays?");
  if (!o.hours.trim()) q.push("What working hours or overlap with the team are expected?");
  if (!o.benefits.trim()) q.push("Are there benefits such as health cover, equipment or a learning budget?");
  if (!o.deadline) q.push("By when do you need my answer?");
  q.push("What would my first 90 days look like, and who would I report to?");
  return q;
}

// ---------- G15b drafts (same rule: only your own facts; you approve and send them yourself) ----------

/** A resume summary tailored to one job: skills ordered by what the job asks, and the projects that prove them. */
export function resumeDraft(p: Profile & { summary?: string; location?: string }, job: Job, m: Match) {
  const { have, proven, projects } = facts(m);
  const lines = [p.name, p.headline, [p.location, p.portfolio_url, p.github_url].filter(Boolean).join(" · "), ""];
  lines.push("SUMMARY");
  const years = p.years_experience ? `${Number(p.years_experience)} year${Number(p.years_experience) === 1 ? "" : "s"} of experience` : "";
  lines.push([role(p.headline) ? `${role(p.headline)[0]!.toUpperCase()}${role(p.headline).slice(1)}` : "", years].filter(Boolean).join(" with ") + ".");
  if (proven.length) lines.push(`For the ${job.title} role: hands-on with ${list(proven.slice(0, 5).map((r) => r.skill))}, shown in live projects below.`);
  if (p.summary) lines.push(p.summary);
  lines.push("", "SKILLS (most relevant to this role first)");
  const order = [...proven, ...have.filter((r) => !proven.includes(r))].map((r) => r.skill);
  lines.push(order.length ? order.join(" · ") : "Add skills with evidence on your profile.");
  if (projects.length) {
    lines.push("", "PROJECTS");
    for (const pr of projects) {
      const skills = proven.filter((r) => r.proof.some((x) => x.name === pr.name)).map((r) => r.skill).slice(0, 5);
      lines.push(`- ${pr.name}${pr.live_url ? ` — ${pr.live_url}` : ""}: ${list(skills)}`);
    }
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** A reply to their latest message, by what kind of message it is. [Brackets] are for you to fill in before approving. */
export function replyDraft(p: Profile, job: Job, kind: ReplyKind): string | null {
  const first = p.name.split(" ")[0] || p.name;
  const sign = `\n\nBest regards,\n${first}`;
  switch (kind) {
    case "interview":
      return `Hi,\n\nThank you for getting back to me about the ${job.title} role. I would be glad to talk. These times work for me (please tell me if your time zone needs them shifted):\n- [day and time 1]\n- [day and time 2]\n- [day and time 3]${sign}`;
    case "rejection":
      return `Hi,\n\nThank you for letting me know, and for your time during the process. If you can share any feedback on my application, I would really appreciate it. I would be glad to hear from ${job.company} about future roles.${sign}`;
    case "offer":
      return `Hi,\n\nThank you for the offer for the ${job.title} role. I am excited about it. Before I answer, could you help me with a few questions:\n- Is the pay gross, and how is it paid (salary or contractor invoice)?\n- What working hours and time-zone overlap do you expect?\n- When do you need my answer?${sign}`;
    case "info_request":
      return `Hi,\n\nThank you for your message. Here is what you asked for:\n\n[the information they asked for]\n\nPlease let me know if you need anything else.${sign}`;
    default:
      return null; // an auto-reply or an unclear message: nothing to answer yet
  }
}

/** Placeholders still to fill in: "[day and time 1]". A draft with any left cannot be approved. */
export const placeholders = (text: string) => [...text.matchAll(/\[[^\]\n]{2,60}\]/g)].map((m) => m[0]);
