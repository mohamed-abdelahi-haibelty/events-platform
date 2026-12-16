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

/** Missing required items per step, from the submission rules (absent means none). */
export type MissingByStep = Partial<Record<FillStep, number>>;

/**
 * Where the organizer is: step number, share of the steps behind them with nothing
 * missing, and the minutes still ahead (this step included), from a per-step estimate.
 * A step left with missing items does not count, so the review is only at 100 % when
 * the listing can be sent. `whole` judges every step instead, for a listing that is not
 * being filled in for the first time: its progress is how complete it is.
 */
export function stepProgress(step: EditorStep, missing: MissingByStep = {}, whole = false) {
  const total = FILL_STEPS.length;
  const at = step === "review" ? total : FILL_STEPS.indexOf(step);
  const done = FILL_STEPS.slice(0, whole ? total : at).filter((entry) => !missing[entry]).length;
  const minutesLeft = FILL_STEPS.slice(whole ? total : at).reduce(
    (sum, entry) => sum + EVENT_AUTHORING.stepMinutes[entry],
    0,
  );
  return {
    index: Math.min(at + 1, total),
    total,
    percent: Math.round((done / total) * 100),
    minutesLeft,
  };
}

export type StepState = "done" | "missing" | "current" | "upcoming";

/**
 * How a step shows in the progress: done (ticked) or missing only once it is behind, or
 * wherever it is when the listing is judged as a whole.
 */
export function stepState(
  entry: EditorStep,
  step: EditorStep,
  missing: MissingByStep = {},
  whole = false,
) {
  if (entry === step) return "current" satisfies StepState;
  if (entry === "review" || (!whole && EDITOR_STEPS.indexOf(entry) > EDITOR_STEPS.indexOf(step)))
    return "upcoming" satisfies StepState;
  return (missing[entry] ? "missing" : "done") satisfies StepState;
}
