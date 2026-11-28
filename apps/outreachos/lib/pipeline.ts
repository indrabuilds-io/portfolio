/**
 * Application pipeline: stages, the follow-up each stage suggests, reminder timing and funnel numbers.
 * Pure, unit tested. Nothing here sends anything: reminders are for the person, not messages to employers.
 */

export const STAGES = ["saved", "applied", "interview", "offer", "rejected", "withdrawn"] as const;
export type Stage = (typeof STAGES)[number];
export const isStage = (v: unknown): v is Stage => typeof v === "string" && (STAGES as readonly string[]).includes(v);
export const STAGE_LABEL: Record<Stage, string> = {
  saved: "Saved", applied: "Applied", interview: "Interviewing", offer: "Offer", rejected: "Not selected", withdrawn: "Withdrawn",
};
export const OPEN_STAGES: Stage[] = ["saved", "applied", "interview", "offer"];

/** The reminder a move suggests (the person can change or delete it). */
export function suggestedFollowUp(to: Stage, company: string, today: string): { text: string; due: string } | null {
  const add = (n: number) => new Date(Date.parse(today) + n * 86400_000).toISOString().slice(0, 10);
  if (to === "applied") return { text: `Follow up with ${company} if there is no reply`, due: add(7) };
  if (to === "interview") return { text: `Send a short thank-you note to ${company} after the interview`, due: add(1) };
  if (to === "offer") return { text: `Reply to ${company} about the offer (ask questions before accepting)`, due: add(3) };
  return null;
}

export type Due = "late" | "today" | "soon" | "later";
export function dueState(due: string, today: string): Due {
  const d = Math.round((Date.parse(due) - Date.parse(today)) / 86400_000);
  return d < 0 ? "late" : d === 0 ? "today" : d <= 3 ? "soon" : "later";
}

/**
 * Funnel from stage history: how many jobs ever reached each stage, and the share that moved on.
 * A job counts once per stage, even if it went back and forth.
 */
export function funnel(history: { job_id: string; to_stage: Stage }[]) {
  const reached = (s: Stage) => new Set(history.filter((h) => h.to_stage === s).map((h) => h.job_id));
  const applied = reached("applied"), interview = reached("interview"), offer = reached("offer");
  // An interview or offer implies the application happened even if "applied" was skipped.
  for (const id of [...interview, ...offer]) applied.add(id);
  for (const id of offer) interview.add(id);
  const rate = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
  return {
    applied: applied.size, interview: interview.size, offer: offer.size,
    replyRate: rate(interview.size, applied.size), offerRate: rate(offer.size, interview.size),
  };
}
