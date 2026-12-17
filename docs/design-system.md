# Design system

The visual identity is called **Bento**: every piece of information sits in its own
rounded white tile on a warm grey canvas. Tiles are flat (no border, no shadow), a few
bright accent tiles stand out, and the main buttons are ink-coloured pills. Light theme
only; there is no dark theme in this version.

Everything below is **Built**. The living reference is the `/fr/dev/ui` page.

The refreshed visual specification includes a colour board, responsive references,
loading patterns and a shared email system. Standard registration cards are built in
HTML/CSS with A6 millimetre geometry and RTL layouts. Planned custom cards combine organiser artwork
with a fixed information plate. Downloadable portrait and landscape templates
are served under `/brand/card-template/gabarit-carte-{portrait,paysage}.{png,svg}`. Template guide colours belong only in those files.

## Reference page

Run the app and open <http://localhost:3000/fr/dev/ui>. It shows every token and every
component in every variant. The language switcher in its header opens the same page in
Arabic (`/ar/dev/ui`), where the whole document is right-to-left, dialogs and menus
included. Its sample content stays in French in every language: it is demonstration
data, not interface text. The page returns 404 when `APP_ENV=production` and is never
indexed; it is available locally, in tests and on preview deployments.

| Mobile, left-to-right                                                        | Mobile, right-to-left                                                        |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| ![Reference page at 360 px, LTR](images/design-system/reference-360-ltr.png) | ![Reference page at 360 px, RTL](images/design-system/reference-360-rtl.png) |

Desktop captures: [LTR](images/design-system/reference-1280-ltr.png) ·
[RTL](images/design-system/reference-1280-rtl.png).

## Tokens

The root keeps the browser’s default font size (normally 16 px) so rem-based dimensions
match the scale. The 15 px body size is applied to `body`, not `html`. This preserves
the 54 px default button, 48 px fields and 44 px minimum controls.

All tokens are CSS custom properties in `src/app/globals.css`, the only file allowed to
contain raw colour values. Tailwind exposes them as utilities, so components never
mention a colour directly. Changing a value in `globals.css` changes every component
that uses it.

| Kind              | Utilities                                                                                                                                                                           |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces and text | `bg-background` (canvas), `bg-card`, `bg-primary` (ink), `bg-muted`, `text-foreground`, `text-muted-foreground`, `text-primary-foreground`                                          |
| Accents           | `bg-accent` / `bg-brand-lime`, `bg-brand-peach`, `bg-brand-sky`, `bg-brand-green`, `text-on-primary-muted`                                                                          |
| Charts            | `bg-chart-bar` (earlier columns of the dashboard's day chart; the latest day is `bg-brand-green`)                                                                                   |
| Status            | `bg-success`, `bg-warning`, `bg-destructive` and their `-foreground`                                                                                                                |
| Lines and focus   | `border-border` (hairlines inside tiles only), `bg-input` (fields), `ring-ring`                                                                                                     |
| Radius            | `rounded-xs` 10 · `rounded-sm` 14 · `rounded-md` 16 · `rounded-lg` 20 (tile) · `rounded-xl` 24 · `rounded-full`                                                                     |
| Elevation         | `shadow-sticky` (sticky action bar), `shadow-popover` (menus, sheets, dialogs)                                                                                                      |
| Spacing           | Tailwind's 4 px scale plus `gutter` (12 px) and `tile` (16 px): `px-gutter`, `p-tile`                                                                                               |
| Width             | `max-w-content` (1280 px outer, 1216 px content with 32 px side gutters)                                                                                                            |
| Motion            | `ease-out-soft`; `animate-tile-in`, `animate-nav-in`, `animate-pop`, `animate-bar-grow`, `animate-pulse-ring`, `animate-image-in`                                                   |
| Type              | `text-display` 30, `text-h1` 26, `text-h2` 20, `text-h3` 15, `text-stat` 34, `text-body` 15, `text-small` 13, `text-caption` 11; families `font-display` and `font-sans`            |
| Desktop type      | From `lg` only: `text-hero` 48 (home hero), `text-title` 44 (page title), `text-tile` 22 (tile titles), `text-lead` 17 (compact card titles); same Arabic rules as the other tokens |

Rules: text on lime, peach or sky is always ink; white text only goes on ink, green,
warning or destructive; repeating accent tiles alternate peach → sky → lime
(`ACCENT_TONES`); surfaces stay flat. The loading shimmer is the only gradient. Every text/background pair meets WCAG 2.2 AA. All
animation stops under `prefers-reduced-motion`.

When you add a token, also add it to the class merger in `src/lib/utils.ts` if it
introduces a new name for an existing Tailwind group (a font size, spacing step,
shadow…). Otherwise `cn()` cannot tell, for example, that `text-caption` is a size and
drops it next to `text-foreground`.

## Fonts

| Font              | Loaded by                                                                     | Used for                                            |
| ----------------- | ----------------------------------------------------------------------------- | --------------------------------------------------- |
| Plus Jakarta Sans | `next/font/google`, `src/lib/fonts/latin.ts`                                  | Headings, primary buttons, figures (`font-display`) |
| Inter             | `next/font/google`, `src/lib/fonts/latin.ts`                                  | Body and interface text (`font-sans`)               |
| Thmanyah Sans     | `next/font/local`, `src/lib/fonts/arabic.ts` (files in `src/fonts/thmanyah/`) | All Arabic text                                     |

The Latin fonts are self-hosted at build time; no request goes to Google. The Arabic
font's CSS variable is applied only on an Arabic subtree (`lang="ar"`), so French and
English pages never download it; a browser test checks this. Under `:lang(ar)` the
tokens switch to Thmanyah Sans with taller line heights (body 1.6, headings ≥ 1.15), no
negative letter spacing, and weights the font has (900 for display, h1 and figures; 700
for h2 and h3). Digits stay Western in every language.

Performance choices (slow 4G, see `docs/seo.md`):

- Thmanyah files are subsets of the originals: Basic Latin, Latin-1, the Arabic block
  and punctuation, with the default OpenType features (Arabic shaping, required and
  contextual ligatures, marks, kerning), inlined CFF subroutines and no CFF hinting.
  Arabic UI text renders pixel-identical to the original files in Chromium; hinting only
  matters to hinting rasterizers (Windows at small sizes). About 43 kB per weight instead
  of 78 kB. `scripts/subset-arabic-font.sh` rebuilds them from the originals in git
  history (requires `fonttools` and `brotli`). Do not add the original files back.
- Medium (500) is not loaded: Arabic text set at 500 (dates, captions) renders in
  Regular. Arabic pages fetch three Thmanyah files at first paint (Regular, Bold, Black).
- Inter is not preloaded, because Arabic pages never use it; French and English pages
  request it as soon as the stylesheet applies. The developer credit (Inter in every
  locale) uses `content-visibility: auto`, so its font is fetched only near the credit.

## Components

`src/components/ui/` holds the shadcn/ui components, restyled for this design (Base UI
primitives underneath). Use them as they are; add a variant here rather than overriding
styles in a feature.

| Component                                                                       | Variants and notes                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                                                                        | `variant`: `default` (ink pill 54 px), `secondary` (white 48 px), `ghost` (44 px), `destructive` (48 px), `icon` (44 × 44, needs `aria-label`); `size="md"` gives the 48 px sans size; `width="full"`. Style a link with `buttonVariants()`; never nest a button in a link |
| `Input`, `Textarea`, `Select`                                                   | One 48 px borderless style on `bg-input`                                                                                                                                                                                                                                   |
| `Field`, `FieldLabel`, `FieldDescription`, `FieldError`, `FieldRow`, `FieldSet` | Label above the control; `FieldError` is a polite live region; `FieldRow` puts two short fields side by side; `orientation="horizontal"` for switch and checkbox rows                                                                                                      |
| `Checkbox`, `RadioGroup`, `Switch`                                              | 22 px boxes; 52 × 32 switch, green when on. Give them an `id` and a label with `htmlFor`                                                                                                                                                                                   |
| `Card` (the design's Tile)                                                      | `tone`: `default`, `primary`, `lime`, `peach`, `sky`, `green`, `muted`; `span`: 1, 2, `full`; `padding`: `default`, `image`, `none`. `CardTitle` is an `h3`                                                                                                                |
| `Badge`                                                                         | 22 px pill: `default`, `sponsor`, `featured`, `muted`, `success`, `warning`, `destructive`                                                                                                                                                                                 |
| `ToggleGroup`, `Toggle` (chips)                                                 | 36 px pills. `surface`: `canvas` (white) or `tile` (muted); `multiple` shows lime with a check; `scroll` makes one sideways-scrolling row                                                                                                                                  |
| `Tabs`                                                                          | Segmented: white pill track, active item ink                                                                                                                                                                                                                               |
| `Dialog`                                                                        | Bottom sheet on mobile, centred from `md`. `closeLabel` shows the close button                                                                                                                                                                                             |
| `Sheet`                                                                         | `side`: `bottom` (default, with grab handle), `start`, `end`                                                                                                                                                                                                               |
| `DropdownMenu`, `Tooltip`, `Toaster` (sonner)                                   | Popover surfaces; ink tooltips and toasts                                                                                                                                                                                                                                  |
| `Popover`, `Calendar` (react-day-picker)                                        | The shadcn date picker's parts. Use them through `DateField`, not directly                                                                                                                                                                                                 |
| `Table`, `Skeleton`, `Avatar`, `Separator`, `Alert`                             | Table rows sit in a white tile; `Alert` variants `default`, `muted`, `tip`, `success`, `warning`, `destructive`                                                                                                                                                            |

Shared components in `src/components/`:

| Component          | Use                                                                                                                                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Logo`             | The ticket mascot as inline SVG. `size`, `withWordmark`, `variant` (`default`, `celebrate`), `motion` (`none`, `idle`, `bob`, `pop`), `label` (defaults to `APP_NAME`)                                                                 |
| `EventCard`        | `featured`, `tile` (half width, accent tone) and `row`. The whole card is one link; pass the cover image as `cover`                                                                                                                    |
| `DateBadge`        | Lime day/month badge                                                                                                                                                                                                                   |
| `EmptyState`       | Mascot, one sentence, one action                                                                                                                                                                                                       |
| `PageHeader`       | The page's single `h1`, with an optional end-side action                                                                                                                                                                               |
| `SectionHeading`   | Section `h2` with an optional "see all" link                                                                                                                                                                                           |
| `LanguageSwitcher` | FR · ع · EN pill: links to the current page in each language, current one lime. On the dark brand panel, the sign-in layout restyles it with CSS classes only. Server Component; see [internationalisation](i18n.md#language-switcher) |
| `FormAlert`        | A form's error region: a destructive tint (`bg-destructive/10`, destructive text) with an icon, never a solid red block                                                                                                                |
| `StatusBadge`      | `confirmed`, `present`, `absent`, `cancelled`, `pending`, `published`, `rejected`, always with a visible label                                                                                                                         |
| `Stat`             | Key figure on an ink or lime tile                                                                                                                                                                                                      |
| `DateField`        | The date field everywhere: native date input until hydration, then a 44 px trigger opening the shadcn date picker (44 px days, Western digits, mirrored in Arabic)                                                                     |

Components never contain user-visible text of their own: labels arrive as props, so
they can be translated (lint rejects text between JSX tags and in `aria-label`, `alt`,
`title`, `placeholder` and `label`). `href` props take the typed `Href` from
`@/lib/i18n/navigation`.

## Right-to-left

Every component uses logical properties (`ms-`, `pe-`, `start-`, `text-start`…), so the
layout mirrors in Arabic without special variants. Back arrows, chevrons, arrows and
"send" icons flip with `rtl:-scale-x-100`; the logo, QR codes, phone numbers and media
do not.

Text in another script keeps its own direction inside the Arabic interface:

- Text typed into a field (`input`, `textarea` without a fixed `dir`) follows its own
  content (`unicode-bidi: plaintext` in `globals.css`): a French description typed in
  Arabic aligns left and keeps its full stop at the end.
- Event content whose language is known (title, summary, audience, description,
  programme) carries `lang` and the matching `dir` (`getDirection`).
- Event titles in lists (calendar, home, organizer pages, "My registrations", the card)
  use `contentProps(titleLocale, className)` (`src/lib/i18n/content-language.ts`): `lang`,
  `dir`, the `content-text` class, which keeps the page's alignment, and for Arabic the
  Thmanyah variable, so a French page downloads the Arabic font only when it shows an
  Arabic title. The list queries return `titleLocale` next to `title`.
- Free text of unknown language (organizer description, venue, names) carries
  `dir="auto"`, or `<bdi>` when it sits inside a sentence or must keep the tile's
  alignment (the person's name in the account sidebar, the account button and the admin
  tile; the event's source inside "added by the team from: …", a rich `<source>` tag).
- A value that is cut with an ellipsis is isolated, so it loses its own end: on the
  card, the organizer name and the venue end with "…" after their first letters.

`tests/e2e/rtl-mixed-text.spec.ts` covers these rules.

## Brand assets

Sources live in `public/brand/`:

- `wordmark-encre.svg` (light surfaces), `wordmark-blanc.svg` / `wordmark-citron.svg`
  (dark surfaces): the Events.mr logo. In the app it is the `Wordmark` component
  (`src/components/wordmark.tsx`, 19 px high in headers), which fills with
  `currentColor` and is named "Events.mr". Never narrower than 90 px; never in the error
  or warning colours.
- `e-icon-*.svg`: the E alone, only where the wordmark cannot fit (favicon, app icons,
  notification badge).
- `ticket-mascot.svg`, `ticket-mascot-celebrate.svg` (success moments only): the mascot
  with the E on its stub, drawn by `Logo` (`src/components/logo.tsx`). Never recolour it,
  never place it on a lime tile, keep it at least 32 px wide. `logo.svg`,
  `logo-celebrate.svg` and `icon.svg` are kept as copies for old links.
- Headers use `BrandLogo` (mascot + wordmark). It is server-only by use: client
  components draw `Logo` alone, so the wordmark path stays out of client bundles.

`pnpm exec tsx scripts/generate-brand-assets.ts` regenerates everything derived from
these sources: `src/components/brand-paths.ts` (compact path data), the favicon set and
touch icon in `src/app/`, `public/icons/`, `public/notifications/`, the email images in
`public/email/` and `public/og-default.jpg`.

## Checks

- Lint rejects raw colours (hex, `rgb()`, `oklch()`…) and physical direction classes in
  `src/`.
- `tests/e2e/design-system.spec.ts` runs axe (WCAG 2.2 AA) on `/fr/dev/ui` and
  `/ar/dev/ui`, and checks that French pages never request the Arabic font while the
  Arabic page does.

## Comparing pages with the mockups

The approved desktop mockups are the target. `pnpm visual:compare` measures a page
against its mockup; it is a development aid, run by hand, not part of `pnpm verify`.

```bash
APP_ENV=test DATABASE_URL= DATABASE_URL_UNPOOLED= pnpm build   # the gate's test build
pnpm visual:compare -- desktop-05 desktop-09        # by name (substring)
pnpm visual:compare -- --area=account               # shell, public, registration, account,
                                                    # organizer, admin, system, arabic
pnpm visual:compare -- --all --responsive           # + 390/834 px against the baseline
pnpm visual:compare -- --all --rtl                  # Arabic page vs the mirrored mockup
```

It needs the Docker test Postgres, a free port 3000 and the mockup export (HTML, PNG and
sample images), which is not in the repository: set `VISUAL_MOCKUPS_DIR` to its `screens`
folder. Each run rebuilds its own database (`<test database>_visual_test`), seeds the
mockups' sample world (`tests/visual/fixtures.ts`: English Night, Rashed Al Majid, Sara Al
Harbi, Comedy Pod…; two of Comedy Pod's past nights carry the custom card option, one
with a design waiting for approval), serves the build against it and compares every selected screen
(`tests/visual/screens.ts` maps each mockup to its route and account) with 2 browser
pages at a time. Event dates keep the mockups' distance from "today", so relative copy
matches and only absolute dates differ. The sample content and posters never go into
any other database. The sample events are written in French, so `--rtl` and the
`desktop-ar-*` screens show their titles and texts left to right inside the Arabic page.

Output, in the gitignored `tests/visual/.out/`: per screen `mockup.png`, `result.png`,
`diff.png` and `report.json` (pixel diff %, texts and boxes matched with their position
and size deltas, computed-style differences), and `index.html` with mockup, result and
diff side by side. `--responsive --save-baseline` stores 390 and 834 px screenshots in
`responsive-baseline/`; later `--responsive` runs diff against them.

The bar for a screen: structural elements within 2 px (x, y, width, height), identical
computed styles (fonts, colours, radii, shadows, padding, gaps) except where a token
rounds a value, and no difference a person notices side by side. Accepted differences
(the Events.mr brand, real data, 44 px touch targets, features that do not exist) are
listed in the project's design notes.

## Loading primitives

`Skeleton` accepts `tone="card" | "ink" | "lime" | "peach" | "sky"` and hides itself
from assistive technology. Match its size and radius to the content it replaces. It
shimmers for 1.4 seconds in the reading direction and stays static under reduced
motion. The `--sk-*` tokens define the five base/shine pairs.

Mount `TopProgress` inside a pending region. It reveals a 3 px ink bar after 300 ms,
clears its timer on unmount and remains static under reduced motion. The reference
page demonstrates its timing, skeleton tones and fixed-width button states. Its colour
board reads token values directly from the stylesheet, including each hex value.
`--guide-*` values are listed as text only; they are reserved for card templates.
