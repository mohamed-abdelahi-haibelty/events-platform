import { EVENT_AUTHORING } from "@/lib/config";

/** The editor's steps, as addresses (`?step=`): four to fill in, then the review. */
export const EDITOR_STEPS = ["basics", "schedule", "registration", "details", "review"] as const;
export type EditorStep = (typeof EDITOR_STEPS)[number];
export type FillStep = Exclude<EditorStep, "review">;
export const FILL_STEPS = EDITOR_STEPS.filter((step): step is FillStep => step !== "review");

/** The former eight steps, now parts of the four. Old links still open the right one. */
const FORMER_STEPS: Record<string, EditorStep> = {
  media: "basics",
  questions: "registration",
  programme: "details",
  sponsors: "details",
};

/** The step a `?step=` value opens; anything unknown opens the first. */
export function editorStepOf(param: string | undefined): EditorStep {
  if (!param) return "basics";
  if ((EDITOR_STEPS as readonly string[]).includes(param)) return param as EditorStep;
  return FORMER_STEPS[param] ?? "basics";
}

/**
 * Where the organizer is: step number, share of the steps already behind them, and the
 * minutes still ahead (this step included), from a per-step estimate.
 */
export function stepProgress(step: EditorStep) {
  const total = FILL_STEPS.length;
  if (step === "review") return { index: total, total, percent: 100, minutesLeft: 0 };
  const at = FILL_STEPS.indexOf(step);
  const minutesLeft = FILL_STEPS.slice(at).reduce(
    (sum, entry) => sum + EVENT_AUTHORING.stepMinutes[entry],
    0,
  );
  return { index: at + 1, total, percent: Math.round((at / total) * 100), minutesLeft };
}
