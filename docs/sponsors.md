# Sponsor inquiries

A sponsor needs no account. They find events that seek sponsors and write to the
organizer through the platform. The organizer gets the inquiry by email and in the
workspace. **No participant data is involved at any point.**

## Where sponsors come in

- **For sponsors page** (`/sponsors`): a public page that can be indexed. It explains
  the flow and links to the calendar filtered on "seeking sponsors" (`/events?sponsors=1`).
- **Calendar**: when the "seeking sponsors" filter is on, each upcoming event card has
  a "Become a sponsor" link under it.
- **Event page**: the "seeking sponsors" banner shows the sponsor contact's **name**
  and a button to the form. The contact's email is never selected by the public read
  (`getPublishedEventBySlug`), so it never reaches public HTML.
- **Form** (`/events/[slug]/sponsor`, French `/evenements/[slug]/sponsoriser`): name,
  company or organisation, email, optional phone, a message of 20 to 2,000 characters,
  and a line saying the details go to the organizer. The page is not indexed and renders
  from the cached event read. From `lg` it has two columns, as in the desktop design: on
  the start side a white event tile (cover, "seeking sponsors" pill, title, date and city,
  contact name) and the privacy note in a sky tile; on the other side the form. Phones keep
  one column, with the green event tile and the note under the form title.

## Code

`src/features/sponsors`:

| File                | Role                                                                        |
| ------------------- | --------------------------------------------------------------------------- |
| `lib/plain-text.ts` | Sanitises to plain text: no tags, no control, zero-width or bidi characters |
| `lib/rules.ts`      | `acceptsSponsorInquiries`, `inquiryRecipient` (pure, unit-tested)           |
| `schemas.ts`        | Form schema shared by the browser and the action; status schemas            |
| `actions.ts`        | `submitSponsorInquiryAction` (public), `updateSponsorInquiryStatusAction`   |
| `queries.ts`        | Inbox list (keyset), detail (opening marks it read), overview summary       |
| `retention.ts`      | Daily purge 12 months after the event ends                                  |
| `components/`       | Public form, status badge, status buttons                                   |

Table `sponsor_inquiries` (migration 0027): event, name, company, email, phone,
message, status (`new`, `read`, `replied`, `archived`), the sponsor's locale.
It holds only what the sponsor typed. Nothing links it to an account or a registration.

## Protection against abuse

In order, inside the action:

1. **Honeypot**: a hidden `website` field. If it is filled, the action answers success
   and stores nothing.
2. **Per-address limit**: 10 a day per client address (HMAC key in `rate_limits`).
   It runs first so random emails cannot create unbounded counter rows.
3. **Turnstile** with its own action, `sponsor-inquiry`.
4. **Event check**: the event must be published, have `seeking_sponsors` on, and be
   added by the platform or belong to an approved organizer.
5. **Per-email limit**: 5 a day.

Lengths are checked in the browser, by the action and by database `CHECK` constraints.
Messages are stored as plain text. React escapes them on display, so links in a message
are never clickable in the workspace.

All limits are in `SPONSOR_INQUIRIES` (`src/lib/config.ts`).

## Emails

- `sponsor-inquiry`: goes to the event's sponsor contact email. If that is empty, it
  goes to the organizer's contact, then the owner's account. It is written in the owner's
  language, and its **reply-to is the sponsor**, so replying answers them directly.
  For an organizer event it links to the inquiry in the workspace.
- For events added by the platform (no organizer), it goes to `AGENCY_CONTACT_EMAIL`.
  If that is unset, it goes to the first administrator. The email has no workspace link.
- `sponsor-inquiry-received`: a short acknowledgement to the sponsor, in their language.

Both are queued in the same transaction as the inquiry (dedupe keys
`sponsor-inquiry:<id>` and `sponsor-inquiry-received:<id>`). Reply-to support was added
to templates (`replyTo` in a template's `build` result) and to the Resend transport
(`reply_to`).

## Organizer workspace

- Event overview: a "Sponsor inquiries" shortcut when the event seeks sponsors or has
  inquiries. It has a badge counting new ones.
- `/organizer/events/[id]/sponsors`: the list, newest first, 30 per page.
- `/organizer/events/[id]/sponsors/[inquiryId]`: the detail. It has a "Reply by email"
  `mailto:` link with the subject filled in, and buttons to set the status. Opening a new
  inquiry marks it read. This is a conditional update from `new` only.

Access is `requireEventAccess(eventId, "manage")` on an event with an organizer.
Administrators do not get an inbox for events added by the platform; the agency gets
those by email.

## Retention

The daily cron step `sponsor-inquiries-retention` deletes inquiries of events that
ended more than 12 months ago, at most 500 per run.

## Analytics

`sponsor_inquiry_opened` (the form was shown) and `sponsor_inquiry_submitted`. Neither
has properties.

## Tests

- Unit: `lib/plain-text.test.ts`, `lib/rules.test.ts`, `schemas.test.ts`, the email
  render test (reply-to, escaping) and the Resend transport test (`reply_to`).
- Integration: `tests/integration/sponsor-inquiries.test.ts` covers refusals
  (not seeking sponsors, unpublished, cancelled, hidden organizer), the honeypot,
  concurrent per-email and per-address limits, recipients and languages, ownership of
  the inbox, no registration data, the public read without the contact email, and
  retention.
- Browser: `tests/e2e/sponsor-inquiries.spec.ts` covers the visitor filtering, opening
  an event, sending without signing in, and the organizer reading, replying and
  archiving. It also checks French and Arabic at 360 px and the For sponsors page.
