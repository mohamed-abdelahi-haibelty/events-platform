# Search metadata and discovery

Public pages use `buildMetadata` in `src/lib/seo/metadata.ts`. It generates a localized
canonical, reciprocal French/Arabic/English alternates and French `x-default`, descriptions,
Open Graph and Twitter cards. The locale layout owns the title template; the helper sets `metadataBase` on public pages. Next.js blocks metadata for its known HTML-limited crawlers (including WhatsApp and
Google Inspection Tool). Normal browsers keep the default streaming and static caching.
`NEXT_PUBLIC_APP_URL` must be the canonical origin before a production build. Preview builds
use their configured value too (`https://staging.events.mr`), so links shared from staging
never carry the Vercel deployment address. There are no additional runtime environment variables.

Event metadata uses the selected translation (with the existing language fallback). Covers
use Cloudinary's named `og_image` transformation: 1200 × 630 JPEG. Other pages use the
Events.mr brand card at `/og-default.jpg` (generated from
`public/brand/og-image-1200x630.png`). Keep every delivered preview image below 300 kB.

## Structured data

`src/lib/seo/structured-data.ts` builds Event, Organization, WebSite, BreadcrumbList and
ItemList objects (the home page's Organization is the agency; an organizer's page has its
own, with its description and website as `sameAs`). `JsonLd` serializes them with HTML/script terminators escaped. Never
interpolate JSON into HTML by hand. Event times contain explicit numeric offsets in the
event time zone; multi-day events retain their complete start/end span. Cancelled events
keep their dates and use `EventCancelled`. Past events stay online and link to the
organizer's upcoming events.

Markup includes available facts only. Free offers use zero MRU; paid admission has only
free-text pricing in the current model, so it has no invented numeric offer. Venue names,
addresses and organizers are omitted when unknown. No performer or rescheduling information
exists in the model. The builder supports explicit virtual locations, but current event
records have no explicit attendance-mode field; callers must never infer online attendance
from an arbitrary URL. Missing recommended facts can produce rich-result warnings. Events
without a sufficiently specific physical location may not qualify for Google's event
experience even though their markup is valid.

## Landing pages and canonical rules

City, domain and type landings use `/events/city/[slug]`, `/events/domain/[slug]` and
`/events/type/[slug]`; French translates the first two to `ville` and `domaine` under
`/fr/evenements`. `/events/this-month` becomes `/fr/evenements/ce-mois`. Each page has a
translated title and introduction, visible breadcrumbs, event links and related landings.
Lists reuse the public event query, tagged `events:list` and `taxonomy`, with hourly cache
life. The date key turns over daily. Empty pages remain accessible with `noindex, follow`.
Merged taxonomy slugs permanently redirect to the current slug. Unknown or retired entries
render the not-found page.

An exact single taxonomy filter or the single “this month” filter canonicalizes to its
landing. Combinations, other date ranges, sponsor searches, past views, personalization
and pagination canonicalize to the calendar with `noindex, follow`. Unknown taxonomy
filters also use the calendar and `noindex`. Tracking parameters do not change the canonical.
Missing/non-public records call `notFound()` in metadata and page rendering. Known
HTML-limited crawlers receive HTTP 404 with noindex. Normal browsers retain the recorded
Cache Components soft-404 default (HTTP 200 with the not-found view and noindex). No
database lookup was introduced into the proxy.

## Crawling

`/sitemap.xml` includes every locale for static public pages, published events (including
past events), approved organizers, and non-empty active landings. Reciprocal language
alternates appear on every entry. Dynamic entries use stored modification timestamps;
static pages omit a timestamp rather than claiming a new modification on each request.
Reads are cached for hours with `events:list`, `taxonomy` and `organizers:list` tags.
Publishing/modifying an event must invalidate `events:list`; approval or edits of a public
organizer must invalidate `organizers:list`. Taxonomy changes invalidate `taxonomy`.

The index projects only public URLs and timestamps. It bounds each event/organizer read
at 5,001 rows and fails if either exceeds 5,000, so it never silently truncates or breaches
the 50,000-URL sitemap limit. Split into keyset-paged sitemap shards before reaching that
limit. Taxonomy aggregates run in SQL, not one event query per landing. Builds stay DB-free.

`robots.txt` allows public routes and excludes API/private/card/development routes in all
locales. Private routes also return `X-Robots-Tag: noindex, nofollow`, including sign-in
redirects. Every preview response carries that header, and preview robots disallows `/`.
Robots exclusion is never an authorization boundary. Brand-derived SVG, PNG, ICO and
Apple touch icons are served by Next.js metadata file conventions.

## Performance checks

`pnpm verify --lighthouse` (or `BASE_URL=<url> pnpm test:lighthouse` against any seeded
deployment) discovers a published event from the sitemap and checks home, calendar and
that event in French and Arabic. Lighthouse CI runs five mobile slow-4G simulations per
URL and asserts the median, warms the pages and one discarded browser navigation first (the cold first run was
an order-dependent outlier), and writes reports to `lighthouse-reports/`. The merge
policy requires it for changes to public pages, layouts, fonts, images or client
JavaScript. No public report upload or paid
service is used. `@lhci/cli` is a development dependency only.

Thresholds: Performance ≥90, SEO/Best Practices/Accessibility ≥95, LCP ≤2.5 s, CLS ≤0.1,
initial external script gzip size ≤220 KiB per page and cached TTFB ≤600 ms. Cached TTFB is the
document's observed server response time (`server-response-time`), checked on every run:
the simulated `timeToFirstByte` adds ~600 ms of modeled slow-4G connection setup that no
application change can affect. TBT is reported as a lab responsiveness proxy;
navigation Lighthouse cannot measure field INP. Sampled Web Vitals remain the source for
INP ≤200 ms. Preview noindex is tested separately; the `is-crawlable` audit is excluded
from the preview SEO score because preview indexing is deliberately prohibited.

The initial JavaScript ceiling replaced the original 130 KiB target on 2026-11-15: the
framework alone (Next.js and React, no product code) ships ~176 KiB, so 130 KiB could not
be met. The ceiling sits just above today's largest page (~206 KiB) and fails the check
when a page grows past it. The owner approved a temporary warning for the Arabic LCP
baseline on 2026-11-14, pending the performance audit; it remains visible in reports.
The other budgets are enforced, and a red budget check prevents merging. The proxy-stack FTP parser is pinned to a patched release
through a narrow package override; the high-severity dependency audit remains enforced.

## Launch checklist

- [ ] Set the final canonical domain and rebuild; verify redirects from alternate domains.
- [ ] Verify domain ownership in Google Search Console and Bing Webmaster Tools.
- [ ] Submit `/sitemap.xml` to both services and check fetched URL/locale counts.
- [ ] Run Google's Rich Results Test on a public event with complete venue details;
      inspect any optional-property warnings against the actual event record. Preview
      robots intentionally prevents the URL crawl: use Code mode with the exact
      preview HTML to inspect markup, then repeat URL mode on the production domain.
- [ ] Inspect live canonical and hreflang reciprocity for French, Arabic and English.
- [ ] Check a shared event URL in a link-preview debugger and WhatsApp on a phone;
      verify delivered image dimensions, MIME type and bytes.
- [ ] Confirm production is crawlable, private pages are noindex, previews remain excluded.
- [ ] Review indexed past/cancelled events, 404 responses, landing coverage and field Web Vitals.

References: [Google Event data](https://developers.google.com/search/docs/appearance/structured-data/event),
[localized versions](https://developers.google.com/search/docs/specialty/international/localized-versions),
[sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).
For framework API details use the installed Next.js documentation, which matches the package version.
