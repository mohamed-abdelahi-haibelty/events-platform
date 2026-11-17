# Registration cards

**Built:** the standard HTML/CSS card, private link, account list, offline storage,
image download, A6 print layout, calendar links, signed QR, registration email and
read-only administrator template preview. Custom templates, scanning and cancellation
screens remain planned.

## Rendering and access

`/[locale]/cards/[cardToken]` (French `/fr/carte/[cardToken]`) requires no sign-in.
The random 128-bit token is the authorization capability; keep links private. Reads
use the unique `registrations.card_token` index. Pages are noindex and private, with
no shared Next.js or CDN cache. Only names from the registration snapshot and card
content are displayed. Signed-in owners can return to their account list.

The standard template is seeded once, approved, in `card_templates`. Its config
controls the logo slots. Cards display the platform logo, the organizer logo (initials
when absent), names, event details and reference. Arabic uses normal text shaping;
QR and reference remain LTR. Cancelled cards show a clear cancelled state without QR;
ended cards show a thank-you. Changing `qr_enabled` takes effect on the next view.

`RegistrationCard` uses relative A6 geometry in CSS. `CardActions` loads
`html-to-image` only for image download; nothing is generated or stored on the server.
The enlarged QR offers a brightness hint and a screen wake lock where supported.

## Keys and QR

Generate a different Ed25519 pair for each environment, redirecting output to a private
file outside the repository:

```sh
pnpm exec tsx scripts/generate-qr-keys.ts --kid p2611 > /secure/path/qr.env
```

Set `QR_SIGNING_PRIVATE_KEY` (base64url PKCS#8, server secret), `QR_SIGNING_KEY_ID`
(1–16 alphanumeric characters), and `NEXT_PUBLIC_QR_PUBLIC_KEYS`
(`kid:base64urlRawPublicKey`, comma-separated). Never paste the private key into logs.
For rotation, use a new id and retain old public keys until their cards expire.

Tokens are `v1.<kid>.<payload>.<signature>`. The signed bytes cover version, key id
and payload. Payload bytes carry registration UUID, event UUID and nonce only.
`verifyToken` works in browsers and workers: WebCrypto Ed25519 first, audited noble
fallback loaded only if unsupported. It returns a typed failure for malformed input,
unknown keys and invalid signatures. A valid signature alone does not prove current
registration status; the future scanner must also check its synced manifest.

QR encoding uses medium error correction and a four-module quiet zone. The card uses
inline SVG. `/api/cards/[cardToken]/qr.png` renders a PNG for email only after checking
the capability, confirmed status, QR option and event end. Responses are private with
a five-minute maximum age; refused requests are no-store 404s.

## Offline and email

Viewing a card saves its page through `cacheForOffline`. The account list is stored
in IndexedDB and its page is saved in the user cache. Online sync removes cancelled
or vanished registrations; sign-out clears user data. An offline copy can remain stale
until the next sync. See [offline behaviour](pwa.md).

Registration queues email-safe HTML in the participant's saved language, with names
from the snapshot, event summary, logos, inline PNG QR when enabled and card/calendar
links. Older confirmation-only queued messages remain supported. The cancellation
link currently opens the card, ready for the planned cancellation screen.

## Verification

- Token tests cover round trips, every single-character mutation, wrong/unknown keys,
  malformed input, fallback verification and payload minimisation.
- Card component and view-state tests cover names, logos, RTL, manual, ended and
  cancelled states. Integration tests cover indexed token access, unique QR codes,
  option changes, account ownership and private PNG delivery/refusals.
- Email tests cover all three languages and old queued payloads.
- Browser journeys cover public-link access, Arabic names, cancellation, the offline
  account-to-card journey and administrator previews at phone and desktop sizes.
