# Notifications (web push and the in-app list)

Participants can receive web push on a phone or computer for what matters on the day.
Email stays the main channel: nothing depends on push, and refusing it changes nothing.
Every notification is also kept in the in-app list behind the bell, pushed or not.

## What is sent (Built)

| Category          | When                                                                                   | Opens              | Default |
| ----------------- | -------------------------------------------------------------------------------------- | ------------------ | ------- |
| `event_day`       | Morning of the event (daily job), "Open my card" and "Directions" buttons              | Card               | on      |
| `reminder_d1`     | The day before, in the same daily run as the D-1 email                                 | Card               | on      |
| `event_changed`   | When a published event's date, time or venue is saved                                  | Event page         | on      |
| `event_cancelled` | When the event is cancelled (organizer or admin)                                       | Event page         | on      |
| `card_updated`    | Reserved for custom cards; nothing sends it yet                                        | Card               | on      |
| `for_you`         | Thursdays, events of the coming weekend in the person's interests, at most once a week | Calendar "For you" | off     |

The settings group them in four switches (`notification_preferences`): event day and
day before, changes and cancellations, card updated, for you. Organizer, scan-agent and
admin notifications are not built.

## Sending rules (`src/lib/push/policy.ts`, pure, unit tested)

- Only to users with an active device and the category on.
- At most `PUSH.dailyCap` (3) per user and local day; changes and cancellations are
  neither limited nor counted.
- Quiet hours (default 22:00–08:00, set per user) in the time zone of the user's newest
  device: the push is delayed to their end. A cancellation of an event on the same day
  is sent anyway. A push that would arrive after its expiry (the event started) is
  skipped; it stays in the list.
- One tag per event (`event-<id>`), so a newer notification replaces the older one on
  the device; TTL 12 hours.
- Payload: title ≤ 40 characters, text ≤ 110, a same-origin `url`, the tag, the icon and
  badge (`public/notifications/`), up to two buttons. Never an email, phone number or
  another participant's name; texts are in the user's language.
- `404`/`410` from the push service revokes the device; other errors retry with the email
  outbox's backoff.

## Data (Built)

- `push_subscriptions`: one row per browser (`endpoint` unique), the keys, a label such
  as "Chrome · Android" (never the full user agent), locale, time zone, last success,
  failures, `revoked_at`. Beyond `PUSH.maxDevicesPerUser` (10) the oldest is revoked.
- `notification_preferences`: absent row means defaults; also holds the sheet's
  "Not now" count and date.
- `notifications`: the in-app list, already in the reader's language, one row per user
  and purpose (`dedupe_key`), purged after 30 days by the daily job.
- `push_outbox`: a sibling of `email_outbox` (see [decisions](decisions.md)), one row per
  user and notification, sent to every active device of the user.

`enqueueNotifications` (`src/lib/push/enqueue.ts`) writes the in-app rows and, for users
with a device, the outbox rows in the caller's transaction; a category turned off writes
neither, and a repeated dedupe key writes nothing, so re-running sends nothing twice.

## Draining

No new cron. The daily job (`/api/cron/daily`, 08:00 UTC) runs `day-notifications`
(event day, day before, Thursday "for you"), then `push-outbox` after the email outbox,
and `push-purge`. `kickOutbox()` drains a few push rows after every response that queued
email or push (registrations, event changes, cancellations). Without VAPID keys nothing
is sent and rows wait.

## Permission flow (never blocking)

- Never asked on page load. Our sheet opens after a successful registration (at most
  every 30 days, three times in all, never after the browser blocked it), and from the
  settings or the bell's "Turn on".
- `Notification.requestPermission()` is only called from the sheet's "Turn on" button
  (`src/lib/pwa/push-client.ts`).
- An iPhone or iPad tab (feature detection: `navigator.standalone === false` and no
  `PushManager`) gets the "add to home screen first" steps instead.
- Push is only offered where a service worker is active.
- Signing out unsubscribes this browser and revokes its row.

## Screens

- Bell in the signed-in top bar with the unread count ("9+"): a page on phones
  (`/notifications`), a panel with the latest five on computers. Public pages stay a
  cached shell without it.
- Account → Notifications (`/profile/notifications`, fr `/profil/notifications`): this
  device on/off, the four switches, quiet hours, the devices with "Remove", and the
  "blocked by the browser" help.

## Service worker

`src/sw/index.ts` handles `push` (shows the notification with icon, badge, tag and
buttons), `notificationclick` (focuses a tab already on the page or opens it, same
origin only, then `POST /api/notifications/opened` marks it read) and
`pushsubscriptionchange` (subscribes again and `PUT /api/push/subscription`).

## Keys

`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`: all three or none (push off).
Generate one pair per environment:

```sh
pnpm exec tsx scripts/generate-vapid-keys.ts --subject mailto:contact@example.org > vapid.env
```

and set each value with the Vercel CLI. Changing the pair invalidates saved devices.

## Analytics

`push_prompt_shown`, `push_prompt_accepted`, `push_prompt_dismissed`,
`push_permission_denied` (with the source), `push_sent` (category and count per drain),
`push_clicked` (category). No personal data.

## Tests

- Unit: `src/lib/push/policy.test.ts`, `prompt.test.ts`, `src/sw/push.test.ts`,
  `src/features/notifications/lib/*.test.ts`.
- Integration: `tests/integration/push-notifications.test.ts` (one in-app and one push
  row per user and event, reruns send nothing, 410 revokes, no personal data in
  payloads, quiet hours, cap, same-day cancellation).
- Browser: `tests/e2e/push-notifications.spec.ts`. Automated Chromium cannot reach a
  real push service, so the spec stands in for it (`fakePushService`); in E2E test mode
  the server captures pushes in `test_mailbox` (template `push`) and the spec delivers
  them to the worker through the DevTools protocol. A real phone is a manual check.
