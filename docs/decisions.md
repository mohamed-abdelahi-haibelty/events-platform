# Decisions

Key technical decisions and their reasons, newest first. Add an entry whenever a choice
would surprise a new developer or would be costly to reverse.

## 2026-11-12: One ordered CI gate with real Postgres and mobile browsers

The `Quality gates` job runs types, lint/format, the i18n placeholder, unit coverage,
serial Postgres integration tests, dependency audit, production build and Chromium/WebKit
smoke tests. A single status covers the entire sequence and stops on failure.
The service database uses no application credentials. Local integration tests require an
explicit disposable `TEST_DATABASE_URL` and never fall back to `DATABASE_URL`.

Coverage includes unimported business-rule and QR code, with 90% lines and branches.
Component tests opt into jsdom; pure rules stay in Node. Browser tests use production
builds, retain failure traces and never retry. Grouped dependency updates run weekly.

The owner chose to keep the repository private on GitHub Free and omit branch
protection. No protection configuration is retained. Contributors must wait for all
CI checks to pass before merging a PR; GitHub does not enforce that policy or reject
direct pushes. Squash-only merges and automatic branch cleanup are configured.

## 2026-11-12: Format only files known to git

Prettier receives its file list from `git ls-files` (tracked plus new files that are not
ignored), so editor and local tool files are never checked or rewritten, while every
project file still is.

## 2026-11-12: Environment variables are validated at startup

`src/lib/env.ts` is imported by `next.config.ts`, so `next dev`, `next build` and
`pnpm typecheck` fail fast with a list of missing or malformed variables. Only `APP_ENV`
and `NEXT_PUBLIC_APP_URL` are required today; each service's variables become required
when that service is wired up, and are format-checked until then. Consequence: CI must
provide a valid set of variables.

## 2026-11-12: Health endpoint runs per request

`/api/health` calls `connection()` so that, under Cache Components, it is never served
from a prerendered response. The commit SHA is inlined at build time from
`VERCEL_GIT_COMMIT_SHA`, or from `git rev-parse HEAD` locally.

## 2026-11-12: date-fns with @date-fns/tz is the date library

Tree-shakeable, immutable, works with native `Date`, and handles time zones through
`TZDate`. User-facing formatting still goes through the i18n formatters.

## 2026-11-12: Node.js 24 LTS

Pinned in `.nvmrc` and `package.json#engines`. Node.js 26 became the active LTS in
October 2026; move once Vercel and CI support is confirmed.

## 2026-11-12: ESLint enforces right-to-left safety and import boundaries

Physical Tailwind direction classes (`ml-*`, `text-left`, …) are lint errors so Arabic
layouts never need special cases, and imports must follow `app → features → lib / db`.

## Foundational design choices

- **Email-code sign-in only, no passwords**: lowest friction on mobile and nothing to
  leak.
- **Organizer and scan agent are relationships, not roles**: one person can be a
  participant, run an organizer and scan for another event.
- **Capacity enforced by a conditional counter update in the registration transaction**:
  correct under concurrency without table locks or a queue.
- **QR codes are Ed25519-signed and verified on the device**: offline verification without
  shipping a secret to scanners.
- **Cards and reports are HTML/CSS, not generated images or PDFs**: correct Arabic shaping
  and right-to-left layout, no storage, minimal compute.
- **Cloudflare does not cache HTML**: Next.js tag invalidation stays the single source of
  cache truth.
- **No Redis or queue service**: a Postgres outbox plus a daily cron is enough at this
  scale and keeps costs down.
