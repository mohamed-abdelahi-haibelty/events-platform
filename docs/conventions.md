# Conventions

Rules marked **(lint)** are enforced by ESLint or the TypeScript compiler, and rules
marked **(check)** by `pnpm i18n:check`; both fail `pnpm check`. The rest are checked in
review and by tests.

## General

- Keep modules small and single-purpose.
- Business rules are pure functions in `src/features/<domain>/lib/`, with no imports from
  Next.js, the database or the network. They are the most-tested code in the project.
- Fix root causes; never silence an error to make a check pass.
- No dead code, no commented-out code.
- Prefer the platform and the framework over a new dependency. Every new dependency is
  justified in its pull request (what, why, size).
- Never hardcode the product name, URLs, limits or plan numbers: use `src/lib/config.ts`
  and `src/lib/env.ts`.

## TypeScript

- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and related flags are
  on **(lint)**.
- No `any`, no non-null `!`, no `@ts-ignore`; `@ts-expect-error` only with a reason
  **(lint)**. Type-only imports use `import type` **(lint)**.
- Validate unknown input with Zod at system boundaries and infer types with `z.infer`.
  Never hand-write a type that duplicates a schema.
- Database row types are inferred from Drizzle (`$inferSelect`, `$inferInsert`).
- Model states as discriminated unions; `switch` on them exhaustively with a `never`
  check.
- Dates are stored and computed in UTC and converted to the event's time zone only for
  display and scheduling, using date-fns with `@date-fns/tz`.

## Next.js

- Server Components by default. Add `"use client"` only for interactivity or browser APIs,
  as deep in the tree as possible.
- Reads live in `queries.ts`. Public reads are cached functions with `cacheTag` and
  `cacheLife`: `use cache: remote` when an anonymous page calls them at request time,
  so every Vercel instance shares the entry, and `use cache` otherwise. Never read
  cookies or headers inside a cached function.
- Mutations are Server Actions in `actions.ts`, built with the shared action wrapper:
  parse → authorize → execute → invalidate → return a typed result. Expected failures are
  returned, never thrown.
- Route handlers are only for auth, cron, sync, uploads, webhooks and health.
- `params` and `searchParams` are async: await them and validate `searchParams` with Zod.
- `proxy.ts` stays tiny with a narrow matcher.
- Every segment that fetches has a `loading.tsx` or a Suspense boundary; every section has
  an `error.tsx`.
- Navigate with `Link`, `redirect` and `useRouter` from `@/lib/i18n/navigation`, never
  `next/link` or the `next/navigation` router helpers **(lint)**. Use `next/font` and
  `next/image` through `<CloudImage>` (Cloudinary loader, fixed widths); never a raw
  `<img>` for content images. Saving a public ID always goes through `verifyUpload`.
- Use `after()` for work that must not delay the response.

## Styling

- Use the design tokens through Tailwind theme variables (see
  [design system](design-system.md)). No raw colour (hex, `rgb()`, `oklch()`…) outside
  `src/app/globals.css` **(lint)**, and no arbitrary pixel value where a scale step exists.
- Server Components that only style a link as a button import `buttonVariants` from
  `@/components/ui/button-variants`, not `button.tsx`: importing `button.tsx` ships the
  Base UI Button client component to that page.
- Merge class names with `cn` from `@/lib/utils`, which knows the custom tokens. In a
  client component that ships on public pages, join classes that never conflict with a
  plain string instead: `cn` and its Tailwind configuration add about 150 KB of
  uncompressed JavaScript to a page that would otherwise not load them.
- Components take their visible text as props; they never hardcode a string.
- Logical properties only: `ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`,
  `text-start`, `text-end`. Never `ml-*`, `mr-*`, `pl-*`, `pr-*`, `left-*`, `right-*`,
  `text-left`, `text-right`, `border-l/r`, `rounded-l/r` **(lint)**.
- Directional icons flip in right-to-left layouts with `rtl:-scale-x-100`.
- User-written text keeps its own direction: `lang` + `dir={getDirection(locale)}` when
  its language is known, `dir="auto"` (or `<bdi>` inside a sentence) otherwise. Fields
  follow their content automatically. Event titles in lists use `contentProps()`. See [design system](design-system.md#right-to-left).
- Mobile first: style for a 360 px screen, then add breakpoints.
- Touch targets are at least 44 × 44 px; focus states are always visible.
- Respect `prefers-reduced-motion` for every animation.
- Every date field uses `DateField` from `src/components/date-field.tsx` (the shadcn date
  picker), never a bare `<input type="date">`. It submits an ISO `YYYY-MM-DD` value under
  its `name`, works without JavaScript, and loads the picker code only on the first tap.
  In an action form, pass `controlProps={form.controlProps(name)}` so errors and focus
  reach it; for far-away dates such as a birth date, pass `yearRange` to get month and
  year dropdowns instead of month arrows.
- Every select field uses `FormSelect` from `src/components/form-select.tsx` (the shadcn
  select), never a native `<select>`. Give it `control={form.controlProps(name)}`; it
  submits the chosen value (or "") through a hidden input under that name, so `readForm`
  and the action schemas are unchanged.
- Browser tests choose values like a user, with `chooseOption` and `chooseDate` from
  `tests/e2e/helpers/fields.ts`.
- `src/components/ui/` is protected: add components through the shadcn CLI, then restyle
  them to the design system deliberately. Prefer adding a variant there to overriding
  styles in a feature.

## Internationalisation

- No user-visible string in code: everything comes from `src/messages/*.json`, with keys
  namespaced by feature (`registration.confirm.title`). Text between JSX tags and
  literals in `alt`, `title`, `placeholder`, `label` and `aria-*` text attributes fail
  lint **(lint)**.
- A new key is added to all three catalogues (fr, ar, en) in the same commit; missing,
  empty and unused keys fail `pnpm i18n:check` **(check)**. Use literal keys
  (`t("title")`); computed keys are allowed only in the shared namespaces.
- Dates, numbers and relative times go through `getAppFormatter` with the event's time
  zone; plurals are ICU messages. Never concatenate strings.
- Arabic uses Western digits (0–9) in data such as dates, counts and phone numbers.
- Translated database content is read through `getLocalized`, which falls back
  fr → en → ar and never returns an empty string.
- Details and examples: [internationalisation](i18n.md).

## Server Actions and route handlers

- Build every Server Action with `createSafeAction` (`src/lib/safe-action.ts`) and every
  form on it with `useActionForm`; see [error handling](error-handling.md).
- Expected failures are codes from `src/lib/errors/codes.ts`, returned with `fail(code)`,
  never thrown (or thrown as `AppError` from deep code). A new expected failure gets a
  code, an HTTP status, three translations and a test.
- Report unexpected errors only through `reportError`, once, where they are caught.
  Log with `logger` (ids only; never names, emails, phones, codes, tokens or bodies).
- Parse and validate input before any logic.
- Authenticate and authorize through `src/lib/authz` before any read or write.
- Return `{ ok: true, data } | { ok: false, error: { code, message, fields? } }`.
- Mutating route handlers are idempotent or carry an idempotency key.
- Rate-limit every action reachable without a session and every action that sends email.
- Never return a database row directly; map it to a response shape with only what the
  caller may see.

## Data

- All SQL goes through Drizzle; raw SQL only through the `sql` template tag with
  parameters.
- Multi-step writes use a transaction. Counters use a conditional `UPDATE`, never
  read-then-write.
- Every list query has a `LIMIT` and a stable order; growing lists use keyset pagination.
- Select only the columns needed; no N+1 queries.
- Images and documents go to Cloudinary; nothing binary goes into the database.
- Migrations are generated by Drizzle Kit, reviewed for destructive statements, and
  committed. Changes are backward compatible: add, backfill, then remove in a later change.

## Schema conventions

Define table groups in `src/db/schema/`; use explicit `snake_case` SQL names and
`camelCase` TypeScript properties. The helpers in `_shared.ts` return fresh builders:
`id()` is a UUID v7 primary key generated by the application; `createdAt()` defaults
to the database clock; `updatedAt()` also refreshes through Drizzle on update. Application
timestamps are `timestamptz` and represent UTC instants. The generated Better Auth
schema is an exception: text UUID v7 IDs and UTC timestamp columns; regenerate it
with `pnpm db:auth-generate`, never edit it manually. Direct SQL inserts must supply
UUID v7 IDs; direct SQL updates must set `updated_at` explicitly.

Use PostgreSQL `pgEnum("<domain>_<state>", [values])` in the owning schema file;
share enums only when their semantics match. Add foreign-key indexes with each feature.
Database row types come from `$inferSelect`/`$inferInsert`. `app_meta` has a unique
text key, text value, UUID v7 ID and both timestamps. Authentication, email, rate limits and audit tables are built.

Generate migrations with `pnpm db:generate`, review the SQL, then apply with
`pnpm db:migrate`. Add custom extension SQL before a migration's first commit.
Never edit a committed migration, use schema push, or migrate production locally.
Use `withTransaction(async (tx) => { ... })` for multi-step writes; returning resolves
after commit, and throwing rolls back every write.

## Accessibility

- Semantic HTML: one `h1` per page, landmarks, real buttons.
- Every input has a label; every error is tied to its field and announced.
- Colour is never the only signal.
- WCAG 2.2 AA contrast; everything outside the camera view works with a keyboard.

## Security

- No secret in client code. Only `NEXT_PUBLIC_` variables declared in `src/lib/env.ts`
  reach the browser.
- Never use `dangerouslySetInnerHTML`, except for JSON-LD produced by the SEO helper.
- User-supplied URLs must be `https:` before being rendered as links.
- Logs never contain personal data, tokens, codes or request bodies.

## Naming

- Files are `kebab-case.ts`; components are `PascalCase` exports in `kebab-case.tsx`.
- Functions are verbs (`registerForEvent`); queries start with `get`, `list` or `count`;
  Server Actions end with `Action`; Zod schemas end with `Schema`.
- Booleans read as questions: `isFull`, `hasQrOption`, `canCheckIn`.

## Telemetry

Use `reportError` for unexpected failures and `track` for the closed analytics
contract. Add event schemas with their feature; all properties must be bounded and
free of personal data. Forward no raw URL, form data, title, referrer or performance
entry. Runtime SDKs stay deferred; do not import Sentry or PostHog directly into
public components. See [observability](observability.md).

## Public search output

Use `buildMetadata` for public page metadata, the structured-data builders for JSON-LD,
and `JsonLd` for serialization. Keep metadata and markup consistent with visible facts.
Use localized landing links for taxonomy navigation and invalidate the public sitemap
tags with publication, taxonomy or organizer changes. See [SEO](seo.md).
