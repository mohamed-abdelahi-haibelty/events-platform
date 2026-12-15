# Security review

Run `pnpm exec tsx scripts/security-inventory.ts` to list Server Actions and route
methods. `tests/integration/access-matrix.test.ts` compares the list with the executable
matrix and runs the entry points against disposable Postgres. It checks anonymous,
participant, foreign organizer, foreign scanner and suspended identities. Account
actions use the current session, so participants, organizers and scanners retain
access to operations on their own account. Signed public links and the cron bearer
token are separate authorization boundaries.

## Server Actions

Each action uses `createSafeAction` to validate its input with Zod before authorization.
The matrix checks malformed input as well as refusal for restricted operations.

| Entry point                                                             | Validation                      | Authorization and scope                                                    |
| ----------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------- |
| `src/app/[locale]/dev/form/actions.ts#submitDemoAction`                 | `demoSchema`                    | Development                                                                |
| `src/app/[locale]/dev/media/actions.ts#verifyDemoUploadAction`          | Inline Zod object               | Development, signed-in uploader                                            |
| `src/features/admin/account-actions.ts#decideAccountAction`             | `accountDecisionSchema`         | Administrator                                                              |
| `src/features/auth/actions.ts#requestCodeAction`                        | `requestCodeSchema`             | Public, rate limited                                                       |
| `src/features/auth/actions.ts#verifyCodeAction`                         | `verifyCodeSchema`              | Public, rate limited                                                       |
| `src/features/cards/actions.ts#saveCardTemplateAction`                  | `saveCardTemplateSchema`        | Administrator                                                              |
| `src/features/cards/artwork-actions.ts#submitCardArtworkAction`         | `submitCardArtworkSchema`       | Event owner                                                                |
| `src/features/cards/artwork-actions.ts#withdrawCardArtworkAction`       | `artworkEventSchema`            | Event owner                                                                |
| `src/features/cards/artwork-actions.ts#createTemplateFromArtworkAction` | `artworkSubmissionSchema`       | Administrator                                                              |
| `src/features/cards/review-actions.ts#sendCardTemplateForReviewAction`  | `templateAssignmentSchema`      | Administrator                                                              |
| `src/features/cards/review-actions.ts#decideCardTemplateAction`         | `templateDecisionSchema`        | Event owner                                                                |
| `src/features/cards/review-actions.ts#assignCardTemplateAction`         | `templateAssignmentSchema`      | Administrator                                                              |
| `src/features/cards/review-actions.ts#resendCardsAction`                | Inline Zod object               | Event owner                                                                |
| `src/features/checkin/actions.ts#checkInAction`                         | `checkInSchema`                 | Event owner or assigned scanner, registration and day must belong to event |
| `src/features/checkin/actions.ts#removeCheckInAction`                   | `removeCheckInSchema`           | Event owner                                                                |
| `src/features/checkin/actions.ts#walkInAction`                          | `walkInSchema`                  | Event owner                                                                |
| `src/features/claims/actions.ts#submitClaimAction`                      | `submitClaimSchema`             | Current organizer, published unclaimed seeded event only                   |
| `src/features/claims/review-actions.ts#decideClaimAction`               | `claimDecisionSchema`           | Administrator                                                              |
| `src/features/events/actions.ts#saveEventDraftAction`                   | `saveEventDraftSchema`          | Approved organizer on own event, or administrator on seeded event          |
| `src/features/events/lifecycle-actions.ts#submitEventAction`            | `eventIdSchema`                 | Event owner                                                                |
| `src/features/events/lifecycle-actions.ts#withdrawSubmissionAction`     | `eventIdSchema`                 | Event owner                                                                |
| `src/features/events/lifecycle-actions.ts#cancelEventAction`            | `cancelEventSchema`             | Event owner                                                                |
| `src/features/events/lifecycle-actions.ts#deleteDraftAction`            | `eventIdSchema`                 | Event owner, never-published draft without an active or paid option        |
| `src/features/events/lifecycle-actions.ts#duplicateEventAction`         | `eventIdSchema`                 | Owner on organizer events, administrator on seeded events                  |
| `src/features/events/moderation-actions.ts#decideEventAction`           | `eventDecisionSchema`           | Administrator                                                              |
| `src/features/events/seeded-actions.ts#saveSeededDetailsAction`         | `seededDetailsSchema`           | Administrator                                                              |
| `src/features/events/seeded-actions.ts#publishSeededEventAction`        | `eventIdSchema`                 | Administrator                                                              |
| `src/features/events/seeded-actions.ts#setEventButtonAction`            | `eventButtonSchema`             | Administrator                                                              |
| `src/features/notifications/actions.ts#subscribePushAction`             | `subscribePushSchema`           | Current account                                                            |
| `src/features/notifications/actions.ts#unsubscribePushAction`           | `pushEndpointSchema`            | Current account, endpoint scoped to the account                            |
| `src/features/notifications/actions.ts#removePushDeviceAction`          | `pushDeviceSchema`              | Device owner                                                               |
| `src/features/notifications/actions.ts#savePushPreferencesAction`       | `pushPreferencesSchema`         | Current account                                                            |
| `src/features/notifications/actions.ts#markAllNotificationsReadAction`  | `emptySchema`                   | Current account                                                            |
| `src/features/notifications/actions.ts#listRecentNotificationsAction`   | `emptySchema`                   | Current account                                                            |
| `src/features/options/actions.ts#requestOptionAction`                   | `requestOptionSchema`           | Event owner, request must belong to event                                  |
| `src/features/options/actions.ts#organizerOptionDecisionAction`         | `organizerOptionDecisionSchema` | Event owner, request must belong to event                                  |
| `src/features/options/actions.ts#sendQuoteAction`                       | `sendQuoteSchema`               | Administrator                                                              |
| `src/features/options/actions.ts#recordPaymentAction`                   | `recordPaymentSchema`           | Administrator                                                              |
| `src/features/options/actions.ts#adminOptionDecisionAction`             | `adminOptionDecisionSchema`     | Administrator                                                              |
| `src/features/organizers/actions.ts#submitOrganizerApplicationAction`   | `organizerApplicationSchema`    | Current account                                                            |
| `src/features/organizers/actions.ts#updateOrganizerProfileAction`       | `organizerProfileSchema`        | Organizer owner                                                            |
| `src/features/organizers/review-actions.ts#decideOrganizerAction`       | `organizerDecisionSchema`       | Administrator                                                              |
| `src/features/privacy/actions.ts#requestPrivacyCodeAction`              | `freshCodeRequestSchema`        | Current account                                                            |
| `src/features/privacy/actions.ts#confirmDataDownloadAction`             | `freshCodeSchema`               | Current account                                                            |
| `src/features/privacy/actions.ts#requestAccountDeletionAction`          | `accountDeletionSchema`         | Current account                                                            |
| `src/features/privacy/actions.ts#requestRectificationAction`            | `rectificationRequestSchema`    | Current account                                                            |
| `src/features/privacy/admin-actions.ts#createDataRequestForUserAction`  | `adminDataRequestSchema`        | Administrator                                                              |
| `src/features/privacy/admin-actions.ts#startDataRequestAction`          | `dataRequestStartSchema`        | Administrator                                                              |
| `src/features/privacy/admin-actions.ts#closeDataRequestAction`          | `dataRequestCloseSchema`        | Administrator                                                              |
| `src/features/privacy/admin-actions.ts#correctSnapshotAction`           | `snapshotCorrectionSchema`      | Administrator                                                              |
| `src/features/profile/actions.ts#saveProfileAction`                     | `profileSchema`                 | Current account                                                            |
| `src/features/profile/actions.ts#saveInterestsAction`                   | `interestsSchema`               | Current account                                                            |
| `src/features/profile/actions.ts#savePreferencesAction`                 | `preferencesSchema`             | Current account                                                            |
| `src/features/profile/email-actions.ts#requestEmailChangeAction`        | `requestEmailChangeSchema`      | Current account                                                            |
| `src/features/profile/email-actions.ts#confirmEmailChangeAction`        | `verifyEmailChangeSchema`       | Current account                                                            |
| `src/features/registrations/actions.ts#registerAction`                  | `registerSchema`                | Current account and completed profile, eligible public event               |
| `src/features/registrations/actions.ts#cancelRegistrationAction`        | `cancelRegistrationSchema`      | Registration owner, by registration ID or card token                       |
| `src/features/reports/actions.ts#logReportPrintAction`                  | Inline Zod object               | Event owner                                                                |
| `src/features/scan/actions.ts#scanCheckInAction`                        | `scanCheckInSchema`             | Event owner or assigned scanner, token and day must match event            |
| `src/features/scan/staff-actions.ts#inviteScanAgentAction`              | `inviteScanAgentSchema`         | Event owner, staff must belong to event                                    |
| `src/features/scan/staff-actions.ts#revokeScanAgentAction`              | `revokeScanAgentSchema`         | Event owner, staff must belong to event                                    |
| `src/features/sponsors/actions.ts#submitSponsorInquiryAction`           | `submitSchema`                  | Public, rate limited                                                       |
| `src/features/sponsors/actions.ts#updateSponsorInquiryStatusAction`     | `inquiryStatusChangeSchema`     | Owner of the inquiry’s event                                               |
| `src/features/support/actions.ts#createSupportRequestAction`            | `createSchema`                  | Organizer owner, linked event must belong to organizer                     |
| `src/features/support/actions.ts#withdrawSupportRequestAction`          | `supportWithdrawSchema`         | Organizer owner, only while the request is new                             |
| `src/features/support/actions.ts#changeSupportStatusAction`             | `supportStatusChangeSchema`     | Administrator                                                              |
| `src/features/support/actions.ts#assignSupportRequestAction`            | `supportAssignSchema`           | Administrator                                                              |
| `src/features/support/actions.ts#saveSupportNotesAction`                | `supportNotesSchema`            | Administrator                                                              |
| `src/features/taxonomy/actions.ts#saveTaxonomyAction`                   | `saveTaxonomySchema`            | Administrator                                                              |
| `src/features/taxonomy/actions.ts#deleteTaxonomyAction`                 | `taxonomyItemSchema`            | Administrator                                                              |
| `src/features/taxonomy/actions.ts#mergeTaxonomyAction`                  | `mergeTaxonomySchema`           | Administrator                                                              |

## Route handlers

| Method and route                                    | Validation                                           | Authorization and scope                                                                 |
| --------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------- |
| GET `/[locale]/launch`                              | Locale enum                                          | Public launch redirect, current session only, private response                          |
| GET `/api/admin/audit-log/export`                   | Audit filter schema and locale enum                  | Administrator                                                                           |
| GET `/api/auth/[...all]`                            | Exact path allowlist, Better Auth request validation | Liveness is public. Session data requires an active session and is scoped to the caller |
| POST `/api/auth/[...all]`                           | All requests return 404                              | Disabled                                                                                |
| GET `/api/cards/[cardToken]/qr.png`                 | Card token schema                                    | Opaque card capability, live registration only                                          |
| GET `/api/claim-evidence/[id]`                      | UUID                                                 | Administrator, audited short-lived file URL                                             |
| GET `/api/cron/backup`                              | Fixed bearer-token comparison                        | Production cron or authorized backup-only operator                                      |
| GET `/api/cron/daily`                               | Fixed bearer-token comparison                        | Cron secret                                                                             |
| GET `/api/events/[slug]/ics`                        | Slug and locale schemas                              | Public published event                                                                  |
| GET `/api/health`                                   | Liveness or readiness query schema                   | Public status and deployment revision                                                   |
| POST `/api/notifications/opened`                    | Same-origin JSON and notification ID                 | Active session and notification owner, foreign IDs leave rows unchanged                 |
| POST `/api/notifications/prompt-dismissed`          | Same-origin JSON and empty object                    | Current account                                                                         |
| GET `/api/option-invoices/[id]`                     | UUID                                                 | Administrator or the event’s organizer, audited short-lived file URL                    |
| GET `/api/organizer/events/[id]/registrants/export` | UUID, locale and format                              | Owner of the organizer event, audited export                                            |
| GET `/api/organizer/events/[id]/report/export`      | UUID and locale                                      | Owner of the organizer event, audited export                                            |
| GET `/api/privacy/export`                           | Format and signed grant                              | Active session with a fresh-code grant tied to the same account                         |
| GET `/api/private-documents/[id]`                   | UUID                                                 | Administrator, audited short-lived file URL                                             |
| PUT `/api/push/subscription`                        | Same-origin JSON and subscription schema             | Current account, previous endpoint removal scoped to that account                       |
| GET `/api/reminders/off`                            | Signed, expiring and single-use token                | Opt-out capability for the specified account                                            |
| GET `/api/scan/[eventId]/manifest`                  | UUID and pagination schema                           | Event owner or assigned scanner                                                         |
| POST `/api/scan/[eventId]/sync`                     | Same-origin JSON, UUID and bounded sync schema       | Event owner or assigned scanner, attempts scoped to the same event                      |
| POST `/api/uploads/sign`                            | JSON kind, declared type and size                    | Active session, with a separate custom-card eligibility check for artwork               |

## Web controls

- Next.js sets HSTS, nosniff, referrer policy, frame denial and permissions policy.
  Only scanner pages allow same-origin camera access. The document CSP restricts
  source origins and disables inline script attributes and runtime evaluation in
  production. The service worker has its own fetch policy.
- Public documents allow the framework’s inline bootstrap scripts and keep their
  existing cache behavior. Private documents render per request and use nonce-based
  script execution. Preview responses use report-only headers. The browser fixtures
  collect top-level violations across the journey suite.
  [Next.js CSP documentation](https://nextjs.org/docs/app/guides/content-security-policy)
- Auth cookies use Secure, HttpOnly, SameSite=Lax and a host-only prefix on HTTPS.
  Better Auth validates the canonical deployment origin, and the raw mutation
  catch-all is disabled. Sign-in returns to validated internal paths. Session
  cache hits still check current suspension and revocation.
- Sign-in code requests use IP, address and resend budgets with Turnstile.
  Organizer applications require a completed session, account budget and Turnstile.
  Sponsor inquiries use a honeypot, IP and sender budgets, Turnstile and an eligible
  published event. Resend and fresh-code flows share the OTP budgets. Transactional
  notifications use state transitions, deduplication and the outbox delivery cap.
- Uploads are signed with a per-upload random ID bound to the uploader, kind and
  environment. New attachments recheck this binding and Cloudinary’s folder,
  delivery type, detected format, dimensions and size. The immutable ID prevents
  signed retries from replacing an attached file. Existing verified attachments
  can be retained by the same authorized operation.
- The repository is public. GitHub secret scanning and push protection are enabled,
  and the full history was scanned with Gitleaks before it was published (only
  synthetic test values matched). The local pre-commit hook also scans staged changes
  using Gitleaks with full redaction. Pull requests from forks get no secrets and need
  the owner's approval before a workflow runs; the CI jobs hold only test values. The separate dependency audit runs in `pnpm check`.
  The dependency tree pins patched esbuild and minimatch releases. The existing
  approved picomatch audit exception remains while the fixed release is unavailable.
  [GitHub secret scanning availability](https://docs.github.com/en/code-security/concepts/secret-security/about-alerts)

## Personal data flow

| Data                                        | Storage and authorized readers                                                                              | Delivery                                                                                                                                            |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name, email, phone, city, birth date        | Account profile, accessible to the account owner. The audited data-request view is scoped to its requester. | Sign-in codes go to the account address. Organizers receive names and the exact additional fields selected and accepted at registration.            |
| Interests and preferences                   | Account and personal event matching.                                                                        | Used for the account’s own recommendations and notices.                                                                                             |
| Event answers and consent                   | Registration snapshot, accessible to the participant and event organizer.                                   | Scoped registrant list, detail and on-demand export. The audit trail records the export actor, event and row count.                                 |
| Attendance                                  | Event-day check-ins, the participant’s own record, and event-scoped operations.                             | Reports use grouped totals. The authorized scanner manifest carries only the information needed to identify a registration and validate attendance. |
| Sponsor contact                             | Sponsor inquiry and the relevant organizer inbox.                                                           | Sponsor-supplied contact and message go to the organizer. The acknowledgement contains no participant details.                                      |
| Support contact and message                 | Individual organizer request and administration pipeline.                                                   | The request contains the organizer’s submitted contact and message. The system does not join or attach registrant records.                          |
| Supporting documents, evidence and invoices | Cloudinary authenticated delivery with application references.                                              | An audited, short-lived signed link after a role and object check.                                                                                  |

Private endpoints use no-store responses. Public read models and analytics use separate
projections. Browser push checks provider destinations before delivery and requires the
current subscription keys before an endpoint can move to another account on a shared device.

Structured application logs omit raw errors, supplied field names and account IDs.
Sentry keeps redacted exception types, script coordinates and controlled operational tags.
PostHog uses anonymous in-memory identity and a closed catalogue of event properties.
Participants’ own email notifications use the typed templates in the outbox.

| Daily cleanup                 | Rule                                                                 | Regression coverage         |
| ----------------------------- | -------------------------------------------------------------------- | --------------------------- |
| Verification, rate-limit rows | Expired verification records and old rate windows after two days     | `email-cron.test.ts`        |
| Email                         | Finished rows after 30 days. Queued rows stay eligible for delivery. | `email-cron.test.ts`        |
| Audit                         | Fixed database cutoff after two years, bounded by batch size         | `audit-log.test.ts`         |
| Rejected organizer documents  | After 90 days, excluding rows under active review or resubmission    | `admin-daily.test.ts`       |
| Sponsor inquiries             | 12 months after the associated event ends                            | `sponsor-inquiries.test.ts` |
