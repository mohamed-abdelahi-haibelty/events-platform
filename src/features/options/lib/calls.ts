/** What came of a call to an organizer who asked for an option. */
export const CALL_OUTCOMES = ["no_answer", "call_back", "awaiting_payment", "note"] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

/** Organizers are promised a call within a day (`options.request.reassurance`). */
export const CALL_PROMISE_MS = 24 * 60 * 60 * 1000;

export type CallFacts = {
  /** When the organizer asked. */
  requestedAt: Date;
  lastCallAt: Date | null;
  /** The day to call again (`yyyy-MM-dd`, the agency's calendar). */
  followUpOn: string | null;
};

/**
 * Where a waiting request stands for whoever makes the calls: `waiting` (nobody called
 * yet, within the promised day), `late` (nobody called and the day has passed), `due`
 * (the planned follow-up has come), `planned` (a follow-up is set for later) or `called`
 * (called, with no next date).
 */
export type CallState = "waiting" | "late" | "due" | "planned" | "called";

export function callState(facts: CallFacts, now: Date, today: string): CallState {
  if (facts.followUpOn) return facts.followUpOn <= today ? "due" : "planned";
  if (facts.lastCallAt) return "called";
  return now.getTime() - facts.requestedAt.getTime() > CALL_PROMISE_MS ? "late" : "waiting";
}
