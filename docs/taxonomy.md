# Taxonomy

The three reference lists that events, filters and participant interests use: **domains**
(Health, Technology & Digital, …), **event types** (Forum, Conference, …) and **cities**
(Nouakchott, …, plus "Online"). Each entry has a name in French, Arabic and English.

| Part                                       | Status |
| ------------------------------------------ | ------ |
| Tables, constraints and migration          | Built  |
| Seed lists in three languages              | Built  |
| Cached list and slug-lookup queries        | Built  |
| Slug, merge-resolution and merge rules     | Built  |
| Administration screens and merge execution | Built  |
| Use in events, filters and interests       | Built  |

## Tables

`domains`, `event_types` and `cities` (`src/db/schema/taxonomy.ts`) share one shape:

| Column                          | Meaning                                                               |
| ------------------------------- | --------------------------------------------------------------------- |
| `slug`                          | Unique, lower-case ASCII words joined by hyphens; used in public URLs |
| `name_fr`, `name_ar`, `name_en` | Required; the database rejects an empty or blank name                 |
| `is_active`                     | Inactive entries are left out of the lists                            |
| `position`                      | Display order (ties ordered by slug); the seed uses steps of 10       |
| `was_used`                      | Sticky record of use. Existing and default slugs are protected.       |
| `is_deleted`                    | Hides a deleted, never-used entry and reserves its slug.              |
| `merged_into_id`                | The entry that replaced this one, in the same table; never itself     |

A merged entry keeps its row and slug, so old URLs keep working: its slug resolves to the
entry it was merged into. An entry that others were merged into cannot be deleted.

## Administration page

`/admin/taxonomy` lists one vocabulary at a time. The interface language's name leads each
row, the two others follow (Arabic names load the Arabic font on French and English
pages), and the list can be searched by any name or slug and sorted by use
(`lib/admin-list.ts`).

- A correction opens in the entry's own row, so the list keeps its place.
- **À traduire** lists the entries with a name left in another language (an Arabic name
  without Arabic letters, or the reverse), because the three names are required.
- Saving, merging and deleting return to the list, which says what was done and marks the
  entry (`?done=&entry=`).
- A slug that was used is locked. A slug already taken, even by a deleted entry, answers
  `TAXONOMY_SLUG_TAKEN`, and a full list `TAXONOMY_LIST_FULL`.
- Choosing a merge target shows what will move and both addresses. The confirming button
  names the two entries and the page says that a merge is permanent.
- An entry that was used cannot be deleted; the form says to turn it off or merge it.

## Seed

`pnpm db:seed` inserts the lists from `src/db/taxonomy-seed-data.ts` (14 domains, 9 event
types, 14 cities), in one transaction. It adds only slugs that do not exist yet, so it is
safe to repeat and never overwrites later edits (names, order, deactivation, merges).

Every Vercel deployment runs it after the migrations (`vercel.json` build command:
`pnpm db:migrate && pnpm db:seed && pnpm build`), so production and each preview database
have the lists. The browser-test server seeds its disposable database the same way.

The default slugs are reserved across deployments. An administrator-created slug can
change up to its first reference or merge.

## Reading the lists

`src/features/taxonomy/queries.ts`:

| Function                | Returns                                                                     |
| ----------------------- | --------------------------------------------------------------------------- |
| `listDomains()`         | Active, unmerged domains in display order: `{ id, slug, names }`            |
| `listEventTypes()`      | Same, for event types                                                       |
| `listCities()`          | Same, for cities                                                            |
| `getBySlug(kind, slug)` | `{ entry, isRedirect }` or `null`; `kind` is `domain`, `event_type`, `city` |

`getBySlug` follows merges: for a merged slug it returns the target with
`isRedirect: true`, so the page redirects to the target's slug. Inactive entries are
returned with `isActive: false`; the page decides how to show them.

Show a name with `localizedName(entry, locale)` (`lib/names.ts`): the name in the page's
locale, falling back French → English → Arabic, never an empty string.

### Caching

Every query is a `use cache: remote` function tagged `taxonomy` (`taxonomyTag()` in
`src/lib/cache/tags.ts`) with the `max` lifetime. Administration actions expire this tag and the event-list tag, including cached landing
pages and sitemap entries. The database client is imported on first
use, so importing these queries never makes a build need a database.

Two places hold the cached result:

- **Prerendering.** A public page that reads taxonomy while it is prerendered stores the
  names in its static HTML. Visitors are then served without any database query, on
  every server instance. This is what keeps public pages database-free.
- **Runtime memory.** A dynamic page fills the in-memory cache of the server instance that
  renders it. On Vercel that cache belongs to one instance and does not survive a cold
  start, so each new instance makes its own first query.

The development page `/fr/dev/taxonomy` (404 in production) renders the three lists per
request. The browser test `tests/e2e/taxonomy.spec.ts` loads it, changes a city's name
directly in the database, reloads, and expects the original name: proof that the second
request did not query the database.

## Rules (`src/features/taxonomy/lib/`)

- `slugify(name)` / `generateSlug(name, taken)`: removes accents, transliterates Arabic
  letters and digits (`نواكشوط` → `nwakshwt`, `٢٠٢٦` → `2026`), keeps at most 60
  characters, and adds the first free `-2`, `-3`, … suffix to a duplicate. `generateSlug`
  returns `null` when the name has no letter or digit.
- `resolveMerged(slug, entries)`: the entry a slug stands for, following successive
  merges; a cycle in stored data throws instead of looping.
- `planMerge(sourceId, targetId, entries)`: accepts a merge only between two different
  existing entries of the same kind, neither already merged, without a cycle; otherwise
  it returns the reason (`same_entry`, `not_found`, `different_kind`, `source_merged`,
  `cycle`, `target_merged`). The transaction rechecks these rules with the source and destination locked.

## Administration

Open `/admin/taxonomy` and choose Domains, Event types or Cities. Each edit requires the
three names. A blank slug on a new entry generates one from the names. Set the position to
reorder a list. Deactivation removes an entry from pickers and filters. Existing events
keep their labels and their taxonomy landing page.

The merge screen shows usage counts and the localized source and destination URLs. A
single transaction repoints events, deduplicates domain interests, and moves city
references on profiles and organizers. It redirects earlier aliases to the final
destination, deactivates the source, and records the merge in the audit log. Merged slugs
serve HTTP 308 redirects. The proxy selects Next.js blocking metadata rendering
for these localized landing routes. That lets the cached lookup set the HTTP status
before streaming begins. The proxy itself performs no data access.
Only entries with no history of use can be deleted.
