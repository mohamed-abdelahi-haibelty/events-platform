# QR scanning and offline check-in

Open **Options → Scan agents** on a QR-enabled event to invite agents by email and open
the scanner. An invitation binds to the account that verifies the address. The list
shows agents who can scan first, then pending invitations with the date they were sent
and a **Resend invitation** button (one email a minute at most, sharing the invitation
rate limit, audited as `scan_agent.reinvited`), then revoked access. Revoking asks for
confirmation and says the agent's scanner stops once it is online. Agents see
appointed, published events from 24 hours before start until 24 hours after end and can
check in registrations for the current event day. Organizers manage attendance
corrections, walk-ins and exports.

## At the door

- Open the event scanner while connected and wait for **Ready for offline use** with the
  registrant count and last update time (until then it shows **Preparing the scanner…**
  and the camera button stays disabled). The camera uses the native QR detector when
  available and falls back to the bundled QR decoder. Once prepared, the event address
  can reopen from the installed service worker shell without a connection.
- Camera responses use the signature, event, current day, the saved registration
  status and the local used-set. A signed card missing from the saved list receives
  **Entry confirmed · to be checked**, in the valid colour with a line saying it is
  checked on reconnection: amber and the clock only mean **Already used**, which shows
  the registrant's name from the saved list so the door can compare. The scanner saves accepted attempts before showing a
  positive result. Offline manual search works with names in the same list and saves
  its check-ins in the same queue. Online manual search also supports consented phone
  numbers.
- The status shows connectivity, waiting scans and when the list last synced. Sync
  runs in the background. Review **Needs attention** (name, time and reason) with
  the organizer if the server rejects an attempt. An organizer can explicitly discard
  unresolved scans for the event on the device, from **This device** at the foot of the
  scanner, after a confirmation. Successful scans and duplicates leave the local queue.
- The organizer's event overview shows the duplicate count. The CSV and XLSX exports
  include a duplicate count per registrant for events with scanning or recorded
  duplicates. Attendance still counts once per registration and day.

## Implementation

The private manifest endpoint at `GET /api/scan/[eventId]/manifest` returns display
names, registration IDs, nonces, status, live check-ins, event days and public keys.
The cursor uses Postgres time captured under the event lock. Keyset pages bound each
response, and modifications to registration status or check-ins appear in the next
delta. The signed-in event document and both scanner endpoints stay network-only.
The worker precaches a localized shell with camera and signature verification
fallbacks. IndexedDB holds the manifest, local used-set, queue and sync metadata.

The device sends batches of up to 100 attempts to `POST /api/scan/[eventId]/sync`.
The server checks the live grant and QR option, repeats signature validation for QR
attempts and returns a result per item plus manifest changes. Batches retry after
connection recovery, on foreground and every 30 seconds while scans are pending.
Failures use exponential backoff with jitter. Background Sync is an extra trigger
where available.

The event row lock serializes reconciliation with live check-ins and corrections.
The earliest eligible scan wins, with the client UUID breaking timestamp ties.
Times up to five minutes ahead are clamped to server receipt time. Larger future skew
and times outside the event day are rejected. The winning attendance keeps its row
ID and losing attempts are stored in `check_in_duplicates`. Repeating a UUID
leaves the stored attendance and duplicate records intact.

Sign-out clears private display data. A new sign-in clears the old scanner identity
and a 403 purges the event manifest. Event manifests expire 48 hours after the event
ends. Expiry is enforced when the app or worker can run. Unsent queue items remain
scoped to the original account and carry the IDs and scan proof needed for retry.
Sync breadcrumbs contain only the batch size.

## Verification

`tests/integration/checkin.test.ts` covers manifest data minimization and deltas,
revoked access, mixed batches, replay, clock bounds, concurrent agents and duplicate
reporting. `tests/e2e/scanner.spec.ts` exercises the scanner at 360 px in French and
Arabic, including offline camera decisions, reload recovery, offline name search,
provisional rejection and expiry. The service-worker sign-out test verifies private
data cleanup and queue retention.
