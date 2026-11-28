/**
 * The bug resolution flow. Pure functions (no database) so the rules are unit tested.
 *
 *   new ──start──▶ in_progress ──fixed──▶ fixed ──verify──▶ closed (fixed)
 *    │                 │                   │
 *    └──── close as won't fix / duplicate / can't reproduce ────▶ closed
 *                      ▲                   │
 *                      └──── reopen ◀──────┘ (and from closed; needs a comment)
 */

export const STATUSES = ["new", "in_progress", "fixed", "closed"] as const;
export type Status = (typeof STATUSES)[number];
export const PRIORITIES = ["critical", "high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const RESOLUTIONS = ["fixed", "wont_fix", "duplicate", "cannot_reproduce"] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

export const STATUS_LABEL: Record<Status, string> = { new: "New", in_progress: "In progress", fixed: "Fixed · verify", closed: "Closed" };
export const PRIORITY_LABEL: Record<Priority, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };
export const RESOLUTION_LABEL: Record<Resolution, string> = {
  fixed: "Fixed",
  wont_fix: "Won't fix",
  duplicate: "Duplicate",
  cannot_reproduce: "Can't reproduce",
};

export type Move = "start" | "fixed" | "verify" | "reopen" | "close";
export const MOVE_LABEL: Record<Move, string> = {
  start: "Start work",
  fixed: "Mark as fixed",
  verify: "Verify & close",
  reopen: "Reopen",
  close: "Close as…",
};

export const isPriority = (v: unknown): v is Priority => PRIORITIES.includes(v as Priority);
export const isResolution = (v: unknown): v is Resolution => RESOLUTIONS.includes(v as Resolution);
export const isMove = (v: unknown): v is Move => v === "start" || v === "fixed" || v === "verify" || v === "reopen" || v === "close";

/** Which buttons a bug in this status shows. */
export function movesFor(status: Status): Move[] {
  switch (status) {
    case "new":
      return ["start", "close"];
    case "in_progress":
      return ["fixed", "close"];
    case "fixed":
      return ["verify", "reopen"];
    case "closed":
      return ["reopen"];
  }
}

export type MoveInput = {
  status: Status;
  move: Move;
  assigneeId: string | null;
  actorId: string;
  comment: string;
  resolution?: string;
  duplicateOf?: string | null;
  bugId?: string;
};

export type MoveResult =
  | { error: string }
  | { status: Status; resolution: Resolution | null; assigneeId: string | null; duplicateOf: string | null; text: string };

/** Checks one move and works out the new state. The server saves exactly what this returns. */
export function applyMove(i: MoveInput): MoveResult {
  if (!movesFor(i.status).includes(i.move)) {
    return { error: `A bug that is "${STATUS_LABEL[i.status]}" cannot do "${MOVE_LABEL[i.move].replace("…", "")}".` };
  }
  const comment = i.comment.trim();
  switch (i.move) {
    case "start":
      // Somebody has to own the work: starting it assigns the bug to you if nobody has it.
      return { status: "in_progress", resolution: null, assigneeId: i.assigneeId ?? i.actorId, duplicateOf: null, text: "started work" };
    case "fixed":
      return { status: "fixed", resolution: null, assigneeId: i.assigneeId, duplicateOf: null, text: "marked it as fixed — waiting for a check" };
    case "verify":
      return { status: "closed", resolution: "fixed", assigneeId: i.assigneeId, duplicateOf: null, text: "checked the fix and closed it" };
    case "reopen":
      if (!comment) return { error: "Please say why you are reopening it." };
      return {
        status: "in_progress",
        resolution: null,
        assigneeId: i.assigneeId ?? i.actorId,
        duplicateOf: null,
        text: i.status === "fixed" ? "reopened it: the fix did not work" : "reopened it",
      };
    case "close": {
      const r = i.resolution;
      if (!isResolution(r)) return { error: "Choose why you are closing it." };
      // "Fixed" must go through the check step, so nobody closes a bug as fixed without testing.
      if (r === "fixed") return { error: "Mark it as fixed first, then verify the fix to close it." };
      if (r === "duplicate") {
        if (!i.duplicateOf) return { error: "Enter the bug this one duplicates, e.g. WEB-12." };
        if (i.duplicateOf === i.bugId) return { error: "A bug cannot be a duplicate of itself." };
      }
      if (r !== "duplicate" && !comment) return { error: "Please add a short comment so the reporter knows why." };
      return {
        status: "closed",
        resolution: r,
        assigneeId: i.assigneeId,
        duplicateOf: r === "duplicate" ? i.duplicateOf! : null,
        text: `closed it as "${RESOLUTION_LABEL[r]}"`,
      };
    }
  }
}

/** "web-12", "WEB 12", "#WEB-12" → { key: "WEB", number: 12 } */
export function parseRef(ref: string): { key: string; number: number } | null {
  // Lazy key: "web12" is WEB + 12. A dash keeps keys with digits clear: "A1-5".
  const m = /^#?\s*([A-Za-z][A-Za-z0-9]{1,5}?)[-\s]?(\d{1,7})$/.exec(ref.trim());
  if (!m) return null;
  return { key: m[1]!.toUpperCase(), number: Number(m[2]) };
}

/** Project key from a name: "Mobile app" → "MOB". 2–6 letters/digits, starting with a letter. */
export function validKey(key: string) {
  return /^[A-Z][A-Z0-9]{1,5}$/.test(key);
}
export function suggestKey(name: string) {
  const letters = name.toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim();
  const words = letters.split(/\s+/).filter(Boolean);
  const k = words.length > 1 ? words.map((w) => w[0]).join("").slice(0, 4) : (words[0] ?? "").slice(0, 3);
  return /^[A-Z]/.test(k) && k.length >= 2 ? k : "BUG";
}
