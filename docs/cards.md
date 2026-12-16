# Registration cards

**Built:** the standard HTML/CSS card drawn from shared A6 geometry, private link,
account list, offline storage, full-screen QR, A4 print sheet with crop marks and an
ink-saving option, 1240 × 1748 px image download, calendar links, signed QR,
registration email, current-day entry stamp and editable standard and custom templates.
The signed-in owner can cancel
from the card page; a cancelled event shows the `event_cancelled` state (no QR).

## Rendering and access

`/[locale]/cards/[cardToken]` (French `/fr/carte/[cardToken]`) requires no sign-in.
The random 128-bit token is the authorization capability; keep links private. Reads
use the unique `registrations.card_token` index. Pages are noindex and private, with
no shared Next.js or CDN cache. Only names from the registration snapshot and card
content are displayed. Signed-in owners can return to their account list.

The standard template is seeded once, approved, in `card_templates`. Its config
keeps both logo slots. Standard cards display the platform logo, the organizer logo (initials
when absent), names, event details and reference. The neutral logo plate supports
transparent light and dark marks. Arabic uses normal text shaping;
QR and reference remain LTR. Changing `qr_enabled` takes effect on the next view.

State precedence is `cancelled` (registration), `event_cancelled`, `past`,
`checked_in`, then `valid` (QR) or `no_qr` (manual reference). A card turns `past`
at midnight after the event's end in the event's time zone (`lastDayEnd`). While the
card is active, `resolveToday` selects the current event day, including a day whose
doors are still open after midnight. The private card and account payloads include
only the timestamp of a live check-in for that day. The stamp clears on the next
online view when the event day changes or an organizer removes that check-in.

The ticket stamp overlays the stub and dims an enabled QR to 18%. The account uses
the same localized date and time. The full-screen view places the stamp below the
full-contrast QR so the scanner can still read the code and report a repeat scan.
The ticket stamp animates on its first appearance per check-in on that device.
Reduced motion and unavailable storage leave the stamp static.

## Template workflow

- **Admin → Templates** opens on what is left to do: the organizers' open requests
  (briefs and artwork, soonest event first; they count in the admin queue
  `cardRequests` and the sidebar), then the custom designs. Designs sent back with
  changes come first, then the latest touched; tabs filter by stage (changes
  requested, draft, with the organizer, approved), search covers the design and the
  organizer name, and paging is keyset in both directions. The shared standard card
  sits beside the list.
- **Editor.** Three groups: who it is for (name, organizer), visual identity
  (palettes, the brief's colours, four colour fields with their contrast ratio and a
  one-press fix, background artwork), and layout (folded on a new design: orientation,
  logo, fields, custom line, QR). The preview follows every change in French or
  Arabic, with or without QR, on sample data, long names, or one of the organizer's
  next events, scaled or at real size; on phones it opens in a sheet. Unsaved changes
  are marked, can be discarded, and leaving asks first. The versioned schema enforces
  4.5:1 text/background contrast, an always-visible participant name, an opaque text
  surface over artwork, a minimum 128 px QR plate, and a four-module quiet zone around
  black modules on white.
- **From a brief.** "Create the template" on a brief opens the editor with the brief's
  colours and note. Saving the first draft moves the brief to `in_progress` and links
  it, so another administrator sees the work has started (a second claim is refused).
- **Managing a design.** **Withdraw** takes back a design sent by mistake while the
  organizer has not answered (`card_template.review_withdrawn`); the draft can then be
  edited and sent again. **Remove from the event** puts the standard card back on that
  event (`card_template.unassigned`), without email. **Duplicate** copies a design as a
  new private draft for the same organizer (`card_template.duplicated`). An approved
  design can be assigned to several of the organizer's events at once, all or none;
  replacing another design asks first.
- **Standard card.** Its page shows the live card first. Editing is a deliberate step,
  and saving asks for confirmation with the card before and after, since it changes
  every card without a custom design at once. **Restore the original card** puts the
  lime ticket back (`card_template.restored`).
- **Send for review** locks the saved draft and sends the event organizer a notice.
  The organizer opens **Options → Custom card** to preview real event titles,
  dates, venue and logo with sample participant data. The owner may approve or
  request changes with a comment. Each new submission has a fresh review ID so a
  stale tab cannot approve another revision.
- **Approve** records the review, approves and assigns the design and queues the
  confirmation in one transaction. The standard card has the Events.mr
  and organizer logos. Custom cards carry the organizer’s logo and palette.
- **Notify registrants** is an explicit one-time request per event. The email links
  to the private card. The first batch queues up to 200 messages, and the existing
  daily cron continues up to five pending batches per run. All updates use the
  lowest priority.
- Turning off the option clears the assignment. Card rendering also validates the
  active flag, account ownership of the template, approval, assignment and readable
  design. The current standard design is the fallback. Already-delivered emails
  retain their original HTML and link to the current card.

## Organizer artwork (own design around a fixed info plate)

With the custom-card option active, the organizer opens **Options → Design my card**
(`/organizer/events/[id]/card`). A five-step tracker shows where the card is: your
design → check → HEC fine-tuning → your approval → live (`lib/artwork-steps.ts`).

- **Template.** PNG and SVG templates, portrait and landscape, are served from
  `public/brand/card-template/`. The designer draws the whole A6 card (with 3 mm bleed)
  around the info plate, which never moves.
- **Fixed numbers** (`src/lib/cards/artwork.ts`). File 1311 × 1819 px portrait or
  1819 × 1311 px landscape (300 dpi, 3 mm bleed), JPEG, PNG or WebP, at most 5 MB.
  1240 × 1748 / 1748 × 1240 px (no bleed) is accepted with a warning. Plate: 95 × 47 mm
  at x 5, y 96 mm (portrait), 47 × 95 mm at x 96, y 5 mm (landscape, on the right in
  every language); file pixels x 94–1217, y 1169–1724 (portrait). Safe zone 5 mm.
- **Checks.** `checkCardArtwork({ format, bytes, width, height })` is pure. The page runs
  it before uploading. If the file fails, a refused screen lists the exact errors and how
  to fix them, and nothing is sent. The server runs it again on Cloudinary's stored
  metadata when the organizer submits, and never trusts the browser. Submitting also
  requires three confirmations: nothing important under the plate; no QR, barcode or
  fake name in the artwork; rights to the images and logos.
- **Design v2.** The organizer picks the plate style (`white`, `ink` or `accent`; the
  accent needs at least 4.5:1 with ink text), optional date and time, an optional free
  line (40 characters, same for everyone) and the QR size (32–40 mm, default 37). The
  name, reference and QR always show, and the agency logo never does. The server
  stores these as a version 2 design (`layout: "artwork_plate"`, `artworkPublicId`,
  `orientation`, `plate`, `fields`, `qrSizeMm`). Version 1 designs parse unchanged.
- **Renderer.** `<ArtworkPlateCard>` draws the artwork box at 111 × 154 mm, offset by
  −3 mm so the bleed stays hidden, then the plate on top at fixed physical coordinates.
  In Arabic only the plate content runs right to left (the QR moves to the other side
  inside the plate). Every card state works (valid, checked in, no QR, cancelled,
  past). The QR is always black on white. Email shows the artwork as a linked image and
  the plate as a table. Print uses the full-size copy over the screen copy.
- **Brief instead.** "HEC designs it" sends a logo, two colours and a note.
- **Submissions** (`card_artwork_submissions`). Each event has at most one open
  submission (`submitted` or `in_progress`). The organizer can replace the file while it
  is `submitted`, and can withdraw. Admins see the open ones in **Admin → Templates →
  Requests** with their checks. **Create the template from this artwork** makes a draft
  custom template from the proposed design (status `in_progress`). Sending any template
  for review moves the event's open submission to `template_ready`, and the 035 review
  and approval follow. Audit rows: `card_artwork.submitted`, `.replaced`, `.withdrawn`,
  `card_template.created_from_artwork`.
- **Emails.** `card-artwork-submitted` goes to administrators at the lowest priority,
  at most once per administrator per UTC day. The organizer gets the existing "ready for
  review" email.
- **Lifecycle.** Removing the option withdraws open submissions. Files of withdrawn or
  replaced submissions are no longer referenced, so the daily media cleanup deletes them
  after 48 hours. Files used by any template or by a submission that is not withdrawn
  are kept.

## Geometry, print and image

`src/lib/cards/geometry.ts` is the single source of the card's measurements in
millimetres: card 105 × 148 mm, perforation at 96 mm, and every zone (brand, organizer,
kind, cover, title, tiles, stub box, person, personal note, mascot) plus the date badge
overlay. A unit test checks that zones fit the card and never overlap. The card's root
font size is its width / 105, so 1 em = 1 mm; zones are placed inline with
`inset-inline-start`/`top` in em, which mirrors Arabic by itself. The same component
renders at 358 px on a phone, 420 px on desktop and 105 mm on paper. Edited
designs use flow layout with three field groups and a reserved QR plate.

- **Full-screen QR** (`qr-fullscreen.tsx`): an ink modal with the code on a 310 px
  white plate (quiet zone included), the name, event and reference. Focus stays inside;
  Escape or the close button returns to the card. It keeps a screen wake lock and
  reminds to raise brightness. Everything comes from the page, so it works offline.
- **Print** (`card-print-sheet.tsx` + `.css`, loaded only by the card page):
  `@page { size: A4; margin: 0 }`, the card at exactly 105 × 148 mm, crop marks 6 mm
  long and 3 mm outside the corners, four tips and a footer with the reference and the
  print date. "Économiser l'encre" sets `data-print-eco` on `<html>` (white top, ink
  outlines); the choice is kept in `localStorage` on the device only.
- **Image**: `html-to-image`, loaded on demand, exports the standard card as a
  1240 × 1748 px PNG. Edited designs preserve the displayed aspect ratio. Image
  generation runs in the participant’s browser.

The page follows the phone layout (back button, card, actions) for the owner and the
card-by-link layout (site header, personal-link notice, install tile when the browser
offers installation) for visitors; on desktop the card sits in a 520 px panel beside the
action tiles, under a 40 px title. The signed-in owner can cancel from the page: a
button under the tiles on phones, a quiet link on desktop, both opening the
cancellation confirmation (see [registrations](registrations.md#cancelling-built)).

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
registration status. The scanner checks online or uses its synced manifest.

QR encoding uses medium error correction and a four-module quiet zone. The card uses
inline SVG. `/api/cards/[cardToken]/qr.png` renders a PNG for email only after checking
the capability, confirmed status, QR option and event end. Responses are private with
a five-minute maximum age; refused requests are no-store 404s.

## Offline and email

Viewing a card saves its page through `cacheForOffline`. The account list is stored
in IndexedDB and its page is saved in the user cache. Online account sync refreshes
saved card HTML when a stamp or template revision changes and removes cancelled or
vanished registrations. The worker primes the fixed public artwork and logo variants
when saving card HTML.
Offline copies show the last synced state. Sign-out clears saved cards and stamp
animation markers. See [offline behaviour](pwa.md).

Registration queues email-safe HTML in the participant's saved language, with names
from the snapshot, event summary, logos, inline PNG QR when enabled and card/calendar
links. The card block mirrors the card in table layout (lime top with the cover as the
`og_image` JPEG, date badge, title and tiles; dashed perforation; white stub with QR or
manual reference, person and reference kept LTR). Versioned designs use an email-safe
block with their colors, fields, artwork, organizer logo and QR. Payloads queued before `coverUrl` and
`typeName` existed still render. Older confirmation-only queued messages remain supported. The email's cancel
link (`cancelUrl`) opens the signed-in cancel page; older payloads link to the card.

## Verification

- Token tests cover round trips, every single-character mutation, wrong/unknown keys,
  malformed input, fallback verification and payload minimisation.
- Geometry tests cover fit, no overlap, the perforation and the 300 dpi image size.
- Card component and view-state tests cover names, logos, RTL, no_qr, past (time zone
  and last day) and cancelled states and their precedence. Integration tests cover indexed token access, unique QR codes,
  option changes, account ownership and private PNG delivery/refusals.
- Email tests cover all three languages and old queued payloads.
- Browser journeys cover public-link access, Arabic names, cancellation, the past
  state, the full-screen QR decoded from a screenshot (also offline, with `jsqr`), the
  print box at 105 × 148 mm ± 0.5 mm on one A4 PDF page, the ink-saving option, the
  1240 × 1748 px image, accessibility in French and Arabic, the offline
  account-to-card journey and administrator previews. The scanner journey covers
  check-in to stamped card and account, offline reload, and a repeat scan decoded
  from the stamped full-screen view.
