/** What a notification is about (the `notification_category` enum). No dependencies: the browser analytics chunk imports it. */
export const PUSH_CATEGORIES = [
  "event_day",
  "reminder_d1",
  "event_changed",
  "event_cancelled",
  "card_updated",
  "for_you",
  "org_account_events",
  "org_capacity",
  "org_daily_registrations",
  "org_actions",
  "event_day_scanner",
  "scan_invite",
  "admin_queue",
] as const;
export type PushCategory = (typeof PUSH_CATEGORIES)[number];

export const PUSH_PROMPT_SOURCES = [
  "registration",
  "settings",
  "bell",
  "organizer_application",
  "first_publication",
  "scan_invitation",
] as const;
export type PushOfferSource = (typeof PUSH_PROMPT_SOURCES)[number];
