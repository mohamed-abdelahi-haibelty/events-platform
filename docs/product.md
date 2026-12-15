# Product

A mobile-first, installable web platform that lists upcoming events in Mauritania, lets
anyone register for free with a single reusable account, and offers organizers a paid
QR-code ticketing option. It is built for and operated by Hamed Events & Communication
(HEC), an events and communication agency.

The product is called **Events.mr**, written in Latin script in every language, Arabic
included. The name is defined once as `APP_NAME` in `src/lib/config.ts` (and
`common.appName` in the catalogues); never write it anywhere else. HEC remains the
company that operates the platform: copy about moderation and verification ("the HEC
team checks…", "added by HEC"), card design by the agency, invoices and legal pages keeps
saying HEC. The repository,
Vercel project and Neon project keep the technical name `events-platform`.

## Goals

1. **Catalogue**: every published event is publicly browsable, filterable, shareable on
   WhatsApp, and indexable by search engines with Event rich-result markup.
2. **One account, one-click registration**: a participant creates a profile once and
   registers for any event without retyping it, seeing exactly which data is shared.
3. **Free for organizers, paid options on top**: publishing, registrations, registrant
   list and export, standard card, manual check-in and walk-ins are free. The QR card with
   scanning and the custom-branded card are paid options, activated per event.
4. **Reliable on event day**: QR scanning keeps working without a network and syncs later
   without losing or double-counting a check-in.
5. **Fast and cheap to run**: good Core Web Vitals on a mid-range Android phone over a
   slow connection, on infrastructure that stays within free or low-cost plans.

## Roles

| Role          | Description                                                                  |
| ------------- | ---------------------------------------------------------------------------- |
| Visitor       | Browses the calendar without an account. Sponsors are visitors.              |
| Participant   | Has one profile and registers for events.                                    |
| Organizer     | Publishes events for free and can buy paid options.                          |
| Scan agent    | Appointed by an organizer for one event; can only validate attendance.       |
| Administrator | Runs the platform: catalogue seeding, moderation, accounts, paid activation. |

"Organizer" and "scan agent" are relationships in the data, not account types: the same
person can be a participant, run an organizer, and scan for someone else's event.

## Organizer plans

| Capability                                            | Free               | Paid                         |
| ----------------------------------------------------- | ------------------ | ---------------------------- |
| Publish an event and receive registrations            | Yes                | Yes                          |
| Registrant list and export                            | Yes                | Yes                          |
| Standard card (name, organizer logo, agency logo)     | Yes                | Replaced by the custom card  |
| Manual attendance validation and on-site registration | Yes                | Yes                          |
| Card with QR code, and scanning                       | No                 | Yes                          |
| Custom card in the organizer's colours                | No                 | Yes                          |
| Participation report                                  | Registrations only | Registrations and attendance |

Paid options are sold per event. There is no online payment: the organizer requests an
option in one tap, the agency calls back to agree the price and is paid offline, and an
administrator activates it.

## Core flows

**Participant**: opens a shared link and lands on the event page → registers, creating an
account with an email code the first time → reviews the profile data that will be shared,
answers the event's questions, accepts the privacy policy → receives the registration
card in the account and by email (the card opens offline) → gets reminders 3 days and
1 day before → shows the card or QR code at the door.

**Organizer**: applies for an organizer account, verified by an administrator → creates
an event with custom questions, dates and optional capacity → after light moderation the
event is public and registrations arrive live → optionally requests the QR option and
appoints scan agents → on the day scans codes (offline-capable), validates manually and
registers walk-ins → reads and exports the participation report.

**Administrator**: seeds the catalogue with events that have no registered organizer →
verifies organizers, moderates events, handles claims on seeded events → calls back
organizers who asked for an option, records the deal, activates paid options → follows
support and personal-data requests to closure.

## Platform qualities

- French (default), Arabic (right-to-left) and English.
- Installable Progressive Web App.
- Search-engine optimised, fast, usable on a weak connection.
- Email is the only notification channel at launch.

## Out of scope

Not to be built or scaffolded: event certification or ranking, a sponsor workspace or
matchmaking, ticket or any online payment, participant ratings or reviews, location
tracking (exit detection, zones, heatmaps), WhatsApp or SMS notifications, native mobile
apps.

## Status

| Area                                                                                    | Status  |
| --------------------------------------------------------------------------------------- | ------- |
| Project foundation and tooling                                                          | Built   |
| Automated quality gates and browser smoke                                               | Built   |
| Database infrastructure                                                                 | Built   |
| Isolated previews and production delivery                                               | Built   |
| Design system, colour board and tonal loading                                           | Built   |
| French, Arabic (right-to-left) and English                                              | Built   |
| App shell, information menu, copyright line, optional developer credit, error handling  | Built   |
| Private error monitoring and manual analytics                                           | Built   |
| Email sending infrastructure (sign-in code)                                             | Built   |
| Email-code authentication and authorization core                                        | Built   |
| Optional participant web push and in-app notifications                                  | Built   |
| Operational web push for organizers, scan agents and admins                             | Built   |
| Domains, event types and cities (seeded, cached)                                        | Built   |
| Profile onboarding, private interests, preferences and verified email changes           | Built   |
| Organizer/event schema, pure rules, ownership guards and demo fixtures                  | Built   |
| Organizer application, request page, workspace gate, settings and verified name changes | Built   |
| Administrator verification of organizers                                                | Built   |
| Event authoring: drafts with autosave, preview, submission, cancel, duplicate           | Built   |
| Event moderation, publication emails and the organizer's share panel                    | Built   |
| Events added by administrators, main-button modes, claims and transfer                  | Built   |
| Registration questions: shared profile fields, custom questions, template               | Built   |
| Registration engine: capacity-safe register and cancel (server side)                    | Built   |
| Registration screen: profile step, questions, consent, outcomes, offline                | Built   |
| My events (upcoming/past), cancellation, cancelled-event notices                        | Built   |
| Organizer event dashboard, live registrant list, audited Excel/CSV export               | Built   |
| Manual check-in, walk-ins and per-day attendance (organizers)                           | Built   |
| Paid options: one-tap request, agency call, offline deal, activation, per-event status  | Built   |
| Paid options offered on the event screens, after the first share, and by reminders      | Built   |
| Scan agent grants, offline QR and manual check-in, sync and duplicate counts            | Built   |
| Participation report, Excel and PDF exports, report-ready email                         | Built   |
| Home page and public calendar: URL filters, past events, "For you"                      | Built   |
| Sponsor contact: public form, organizer inbox, For sponsors page                        | Built   |
| Agency support requests: one-tap call request, admin pipeline and board                 | Built   |
| Trilingual taxonomy maintenance, merges and permanent redirects                         | Built   |
| Account search, suspension, administrator roles and organizer status                    | Built   |
| Personal-data rights: download, correction, deletion, erasure, admin queue              | Built   |
| Platform overview with attendance, trends, queues and operations                        | Built   |
| Sensitive-action log with search, detail, CSV and entity timelines                      | Built   |
| Public search metadata, structured data, search landings and sitemaps                   | Built   |
| Installable app, service worker caching, offline page and update prompt                 | Built   |
| Install sheet and guide                                                                 | Built   |
| Everything else listed on this page                                                     | Planned |

Standard registration cards are **Built**: account and private-link access, offline
viewing, signed QR when enabled, the current event day's entry stamp after check-in,
Arabic layout, email, image export and printing.
Custom cards are **Built**. The agency designs the card and the organizer previews
it with event data before approving or requesting changes. The approved design
applies to issued cards while the event option is active. Organizers can send one
update to confirmed registrants. Organizers can also upload their own artwork
around a fixed info plate (checked before upload and on the server) or send a brief;
HEC turns it into a template they approve. See [cards](cards.md) and
[QR scanning](scanning.md).
