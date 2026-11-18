/** The outcomes of the "turn off reminders" link, each with its own static page. */
export const OPT_OUT_STATUSES = ["done", "used", "invalid", "limited"] as const;
export type OptOutStatus = (typeof OPT_OUT_STATUSES)[number];

export function isOptOutStatus(value: string): value is OptOutStatus {
  return (OPT_OUT_STATUSES as readonly string[]).includes(value);
}
