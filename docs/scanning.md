# Online QR scanning

An organizer opens **Options → Scan agents** on a QR-enabled event. They can invite
someone by email, see invited, active and revoked grants, and open the scanner.
A new agent creates an account using the emailed sign-in code. The invitation binds
once to the account that verifies its address. The **Scan** entry in the account and
the scanner home show appointed, published events from 24 hours before start to 24
hours after end. The camera can validate cards for the current event day.

`event_staff` keeps one live grant per event and email or account. Invitations,
email enqueue and audit are atomic. Revocations are audited in the same transaction
as the grant change. Scan and manual validation check the live grant and the event
option while holding database locks through commit. An agent can search consented
names and phone numbers for that event in the manual tab and validate attendance.
Organizer permissions govern registrant lists, exports, corrections and walk-ins.

## Camera and validation

- A full navigation to `/[locale]/scan/[eventId]` enables the camera via
  `Permissions-Policy`. The device asks for access when the agent enables the camera.
  The scanner prefers the rear camera and offers a torch control when reported by the
  video track. Leaving the camera stops its tracks and releases the screen wake lock
  and the service-worker reload guard.
- Native `BarcodeDetector` is used when it supports QR codes. The fallback is the
  QR-only `jsqr` 1.4.0, delivered in a lazy chunk. The same library decodes images in
  browser tests.
- The browser checks the token with `NEXT_PUBLIC_QR_PUBLIC_KEYS`. The action repeats
  verification and checks the event, the registration's current nonce and status,
  and the selected day against the server clock. Online check-ins use server time.
  The rate limit is 90 submissions per account per minute. One device UUID per
  attempt keeps a retry idempotent. The live registration/day unique index protects
  simultaneous scans from different devices.
- A valid result shows the name and returns to the camera after three seconds.
  A used code shows the original time and method. An invalid code gives the reason.
  Each outcome has an icon, a text label, and optional sound and vibration. A code
  held in view is processed once until it is removed or replaced.
- On a lost connection the scanner shows **Reconnecting…**. A failed in-flight request
  can be retried with the same attempt ID. The worker precaches a data-free reconnect
  shell, and authenticated scanner pages stay network-only. Offline attendance and
  synchronization are planned.

## Verification

`tests/integration/checkin.test.ts` covers grant scope, revocation, audit, option
gating, signature and nonce validation, cancellation, and duplicate submissions.
`tests/e2e/scanner.spec.ts` feeds generated QR images to a fake camera at 360 px in
mobile Chromium and WebKit. The journey covers agent appointment, the three scan
outcomes, manual validation and revocation in French and Arabic.
