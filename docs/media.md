# Media (Cloudinary)

Event covers, organizer logos, card artwork and private documents live in one
Cloudinary account on the free plan (25 credits a month). Postgres stores only the
public ID. The pipeline is designed so the free plan lasts.

## Account layout

`pnpm cloudinary:setup` configures the account idempotently (it only creates or
updates):

| Item                  | Value                                                                                                                                                                                                                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Folders               | `prod/`, `preview/`, `dev/` (development and tests), each with `event_cover`, `organizer_logo`, `card_artwork`, `private_document`                                                                                                                                                                             |
| Upload presets        | One per kind, signed only, Cloudinary-generated IDs prefixed by the folder, no overwrite. Images: JPEG, PNG or WebP, stored through `c_limit,w_1600,h_1600,q_auto:good`, except `card_artwork` (stored at its exact print size). `private_document`: authenticated delivery, images or PDF, stored as uploaded |
| Named transformations | `cover_card` 400, `cover_page` 800, `cover_wide` 1200 (16:9, `g_auto`), `cover_lqip` 24 (placeholder), `logo_small` 96, `logo_card` 256, `card_art_screen` 840 wide and `card_art_print` full size (card artwork, flattened on white), `og_image` 1200 × 630 JPEG                                              |
| Seed covers           | Six synthetic covers (`scripts/assets/seed-covers/`) as `dev/event_cover/seed-cover-N` and `preview/event_cover/seed-cover-N`                                                                                                                                                                                  |

Definitions live in `src/lib/cloudinary/variants.ts`; change them there and re-run the
script. Delivery URLs are `t_<name>/f_auto/<public ID>`: `f_auto` must be in the URL,
because inside a named transformation Cloudinary's CDN does not vary on the browser and
always sends JPEG. The script allows each exact chain under strict transformations.
`og_image` is a fixed JPEG (`t_og_image`) for link previews.

Two settings have no API and are set once in the console under **Settings → Security**:

- **Strict transformations: on.** Only the allowed chains can be generated, so a
  crafted URL cannot spend credits. The setup script reports whether it is on.
- **PDF and ZIP delivery: leave off.** Private PDFs are served through the signed
  download API, which works on the free plan without it.

## Uploading

1. `ImageUploader` (`src/components/media/image-uploader.tsx`, wrap it in
   `MediaMessagesProvider`) checks the type and the 5 MB limit before any request,
   resizes to at most 1600 px and re-encodes (JPEG for photos, WebP or PNG for logos to
   keep transparency). It offers file pick and the camera, progress, cancel, replace,
   remove, and retries network failures twice.
2. `POST /api/uploads/sign` (signed-in users, JSON only, 30 signatures per user per
   hour) validates the kind and the declared type and size, then returns a signature
   bound to the kind's preset and this environment's folder. Cloudinary accepts it for
   one hour. Card artwork signatures require an administrator or the owner of an
   approved organizer with a live event that has the custom-card option.
3. The browser uploads directly to Cloudinary; the server never handles the file.
4. **The action that saves a public ID must call `verifyUpload(kind, publicId)`**
   (`src/lib/cloudinary/server.ts`). It refuses an ID from another environment, kind or
   folder, a missing asset, the wrong delivery type or format, and anything over the size
   limits. Replacing a saved image should call `deleteAsset(oldPublicId)` after commit.

`/fr/dev/media` (not in production) demonstrates the whole flow for a signed-in user.

## Displaying

Use `<CloudImage family="cover" | "logo" | "artwork" publicId alt sizes priority? />`
(`src/components/media/cloud-image.tsx`). It reserves the aspect ratio (16:9 or square),
shows the blurred 24 px placeholder under covers, and `priority` preloads the page's LCP
image. `next.config.ts` uses the custom loader `src/lib/cloudinary/loader.ts`, which
maps any requested width to the smallest listed variant at least that wide;
`deviceSizes`/`imageSizes` are exactly the variant widths. Vercel image optimization is
never used; a raw `<img>` is not allowed for content images. Card artwork uses the
existing cover variants for its delivery sizes.

`ogImageUrl(publicId)` gives an event's link-preview image; pages without a cover use
`DEFAULT_OG_IMAGE_PATH` (`public/og-default.jpg`, 1200 × 630, about 12 kB).

## Private documents

`signedPrivateUrl(publicId, format, ttlSeconds)` returns a signed download link that
expires after at most ten minutes. Public delivery URLs for these assets answer 401 or 404. Authorize the reader before issuing a link, and never cache it.

## Cleanup and usage

The daily cron's `media-orphans` step (production only) deletes event covers, organizer
logos and private documents that no row references (`organizer_documents` for
documents) and that are older than 48 hours, reading at most four pages of 500 per folder
per run. For card artwork the cleanup checks the public IDs in saved template
configurations, including drafts. Replaced artwork is eligible after the grace period.

Cloudinary's Admin API sends `null` for absent optional fields (`next_cursor` on a
folder's last page). The response schemas in `src/lib/cloudinary/admin.ts` read `null` and a
missing field alike as `undefined` (`absent()`); use it for any new optional field.

## Document uploader

`DocumentUploader` (`src/components/media/document-uploader.tsx`) attaches 1–N private
documents: images are resized and re-encoded in the browser (which also drops location
metadata), PDFs are sent unchanged, both to the `private_document` preset. File names stay
on the device; the form receives public IDs only, and the saving action verifies each one
(`verifyUpload("private_document", …)`). Signing and retries are shared with the image
uploader (`uploadWithRetry` in `upload-client.ts`). Wrap forms with uploads in
`MediaMessagesProvider`, which also carries the form validation messages. `pnpm cloudinary:usage` prints this month's credits.

## Card artwork: the resize exception

Card artwork is the one kind the browser does not resize: it must arrive at its exact
print size (1311 × 1819 px or 1819 × 1311 px, ≤ 5 MB), checked with
`checkCardArtwork` before upload and again from Cloudinary's metadata when submitted
(`UPLOAD_OPTIONS` in `upload-client.ts`; no edge limit in `verifyUpload` for this
kind). Pages show `card_art_screen` (840 px, `f_auto,q_auto`); printing uses
`card_art_print` (full size, `q_auto:best`). Transparency is flattened on white at
delivery. Budget: about 20 artworks a month × ~2.5 MB stored, two derived files each,
adds well under 0.2 credits.

## Credit estimate

Credits = transformations ÷ 1,000 + GB stored + GB delivered. Assumptions for a busy
month: 40 new covers and 10 logos, each cover producing about 15 derived files (five
variants × up to three formats), 400 stored assets of about 300 kB, and 50,000 public
page views showing four images of about 30 kB:

| Item                                     | Credits           |
| ---------------------------------------- | ----------------- |
| Transformations: about 700               | 0.7               |
| Storage: about 0.2 GB with derived files | 0.2               |
| Delivery: about 6 GB                     | 6                 |
| **Total**                                | **about 7 of 25** |

Delivery dominates; long cache lifetimes and the service-worker image cache keep it
down. Development and test runs so far used 0.11 credits.

## Tests

- Loader and variants: `src/lib/cloudinary/loader.test.ts`; signatures:
  `signature.test.ts`; save-time verification: `verify.test.ts`.
- Components: `src/components/media/*.test.tsx` (rejection before any request,
  fixed widths, placeholder, priority).
- Integration: `tests/integration/upload-signing.test.ts` (anonymous refusal,
  validation, rate limit) and `media-orphans.test.ts`.
- Browser: `tests/e2e/media.spec.ts` uploads real images to `dev/` at 360 px in French
  and Arabic, checks every delivered URL and format, strict transformations and private
  document access, then deletes what it created. It needs the Cloudinary development
  credentials (`.env.local`).
