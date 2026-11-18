/** What a notification is about (the `notification_category` enum). No dependencies: the browser analytics chunk imports it. */
export const PUSH_CATEGORIES = [
  "event_day",
  "reminder_d1",
  "event_changed",
  "event_cancelled",
  "card_updated",
  "for_you",
] as const;
export type PushCategory = (typeof PUSH_CATEGORIES)[number];
