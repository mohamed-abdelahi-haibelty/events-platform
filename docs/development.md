# Development

## First-time setup

See the root [README](../README.md#getting-started). In short: Node.js 24, pnpm 11,
`pnpm install`, copy `.env.example` to `.env.local`, `pnpm dev`.

## Everyday commands

| Command             | When                                                                  |
| ------------------- | --------------------------------------------------------------------- |
| `pnpm dev`          | While developing                                                      |
| `pnpm test:related` | At checkpoints: the unit and integration tests affected by the change |
| `pnpm check`        | Before every push: types, lint/format, i18n, tests, dependency audit  |
| `pnpm build`        | Before opening a pull request that touches build or config            |
| `pnpm format`       | To fix formatting across the project                                  |

The pre-commit hook lints and formats staged files automatically. Formatting covers only
files known to git (tracked, or new and not ignored).

## Branches

- `main` is always deployable and is the only branch that reaches production.
- Work on a short-lived topic branch from an up-to-date `main`, named by type and topic:
  `feat/registration-engine`, `fix/capacity-race`, `ci/quality-gates`, `docs/…`.
- Never commit directly to `main` and never force-push it. Force-push your own topic
  branch only with `--force-with-lease`, before review.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/), imperative mood, lower-case
subject, no trailing period, at most 72 characters:

```
<type>(<scope>): <subject>

<body: what changed and why, wrapped at 72>
```

- Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `build`, `ci`, `chore`.
- Scope is the feature folder or area: `registrations`, `checkin`, `events`, `auth`, `db`,
  `pwa`, `seo`, `i18n`, `ui`, `ci`, `infra`.
- One logical change per commit; tests go in the same commit as the behaviour they cover.
- A database migration is its own commit.
- Never commit secrets, `.env` files (except `.env.example`), build output or generated
  service-worker bundles.

## Pull requests

- One pull request per change, titled with a Conventional Commit subject (it becomes the
  squash commit on `main`).
- Fill in `.github/pull_request_template.md`: what changed, acceptance criteria with the
  check that proves each, evidence (the passing **Quality gate** run, screenshots in
  French and Arabic at 360 px for UI work), migrations, budget impact, self-check.
- Merge with **squash** once the **Quality gate** check passed on the final commit, then
  delete the branch and run `pnpm smoke:production`.
- A pull request whose gate fails is not merged. Never disable a check or skip a test.

## Definition of done

A change is done when:

1. Its behaviour is covered by automated tests where it contains business rules.
2. `pnpm check` and `pnpm build` pass.
3. UI changes were exercised in a real browser in French and Arabic at 360 px width.
4. No invariant in [architecture](architecture.md#invariants) is broken.
5. The root README and the pages in `docs/` describe the project as it now is.

## Protected areas

Change these only deliberately, and say why in the pull request:

- `src/components/ui/*`: shadcn/ui components restyled to the design system; add new ones
  through its CLI and restyle them deliberately.
- `src/db/migrations/*`: committed migrations are never edited; add a new one.
- The auth library's generated schema: regenerate with its CLI, never hand-edit.
- Lint, type and test configuration and `scripts/verify.ts`: may be extended, never loosened.
- Existing tests: change one only when the specified behaviour changed.

## Adding an environment variable

1. Declare it in `src/lib/env.ts` in the right schema (`publicEnvSchema` for
   `NEXT_PUBLIC_` variables, `serverEnvSchema` otherwise) with a precise Zod rule. Public
   variables must also be referenced literally in the `publicEnv` block so Next.js can
   inline them.
2. Add it to `.env.example` with a comment.
3. Set it in each environment through the provider's CLI or dashboard, never in a
   committed file.
4. Update the variables table in the root README.

## Environments

| Environment | Source | Database                  | Email        | Status |
| ----------- | ------ | ------------------------- | ------------ | ------ |
| Development | local  | Neon `development` branch | Test mailbox | Built  |
| Test        | local  | Docker Postgres (`_test`) | Test mailbox | Built  |
| Production  | `main` | Neon `production` branch  | Real         | Built  |

Production changes reach users only by merging to `main`. Production receives schema
changes only through the migration step of the deployment pipeline; nothing edits the
production database by hand.

## Testing

| Level                       | Tool                                  | Covers                                                           |
| --------------------------- | ------------------------------------- | ---------------------------------------------------------------- |
| Unit (built)                | Vitest                                | Pure business rules in `features/*/lib`                          |
| Component harness (built)   | Vitest + Testing Library              | Client components with real logic                                |
| Integration harness (built) | Vitest against a real Postgres        | Transactions, constraints, concurrency                           |
| Smoke tests (built)         | Playwright (mobile Chromium + WebKit) | Key user journeys                                                |
| Accessibility (built)       | axe via Playwright                    | Design system, every area page and the 404, in French and Arabic |
| Performance (built)         | Lighthouse CI against the local build | Performance and SEO budgets (`pnpm verify --lighthouse`)         |

Browser journeys block service workers (Playwright `serviceWorkers: "block"`) except
`tests/e2e/pwa.spec.ts`, which tests the worker. The worker registers only on builds made
with `APP_ENV` production, preview or test: build with `APP_ENV=test pnpm build` before
running the PWA journeys locally (`pnpm verify` already does). See [installable app](pwa.md).

Every test must protect a behaviour that matters and could realistically break.
Integration tests use a real Postgres because transactions, constraints and concurrent
updates cannot be tested against a mock.

### Local test setup

Use a disposable database, separate from development and production. For example:

```sh
docker run --detach --name events-platform-test \
  --publish 127.0.0.1:54329:5432 \
  --env POSTGRES_HOST_AUTH_METHOD=trust \
  --env POSTGRES_DB=events_platform_test postgres:17
```

Set `TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:54329/events_platform_test`
in your untracked `.env.local` or shell. The test runner loads `.env.local` without
overriding shell values. Missing or malformed `TEST_DATABASE_URL` fails integration
tests; there is no fallback to an application database. The host must be loopback, the
database name must end in `_test`, and connection query overrides are refused.
`tests/setup-integration.ts` creates a randomly named local database once per run,
applies all migrations and drops it afterward. The local test role needs CREATEDB permission. In integration files use
`createTestDatabase(inject("databaseName"))` from `tests/helpers/db.ts`, call
`reset()` in `beforeEach` and `close()` in `afterAll`. Reset truncates only application
tables in that run's database. Files and tests run serially; separate runs use separate
databases. Whole databases also isolate explicit public-qualified migration SQL.
Application SQL goes through Drizzle. Pools close in teardown. The original connection
smoke still runs `SELECT 1` on the disposable database.

```sh
pnpm test                 # unit and component tests, with coverage
pnpm test:integration     # real Postgres
pnpm check               # all local quality gates; stops at the first failure
pnpm exec playwright install chromium webkit
pnpm build
pnpm test:e2e             # starts a fresh production server on port 3000
BASE_URL=https://preview.example.com pnpm test:e2e
```

The local end-to-end server listens on `localhost`, not `127.0.0.1`: Next.js builds the
target of a localised-pathname rewrite (`/fr/inscriptions` → `/fr/registrations`) with
`localhost`, so a server bound to `127.0.0.1` would redirect in a loop. Shared
end-to-end helpers live in `tests/e2e/helpers/` (`expectNoAccessibilityViolations`). In
WebKit, as in Safari, Tab skips links: use `Alt+Tab` to move between links. The
development-only pages `/dev/form`, `/dev/skeletons` and `/dev/error` exist for these
tests and as references; they answer 404 in production.

Unit tests live beside source in `*.test.ts` or `*.test.tsx`. They default to Node;
component tests opt into jsdom with `// @vitest-environment jsdom`. Testing Library
cleanup and jest-dom matchers are installed by the unit setup. Import test APIs from
`vitest`; use `tests/helpers/clock.ts` to freeze Date and call the returned cleanup in
`finally`. Add synthetic record factories to `tests/helpers/factories.ts` as needed.

v8 coverage includes all code, including unimported files, under
`src/features/*/lib/**` and `src/lib/qr/**`, excluding test and declaration files.
Both lines and branches must reach 90%. Those directories have no implementation yet,
so coverage is empty today. Unit tests currently cover environment validation, the
fixed-clock helper, ESLint configuration, serving rollback target and asynchronous
Neon schema-copy handling. Browser smoke covers home rendering
and the health endpoint's status, commit SHA and cache headers on Pixel-class Chromium
and iPhone-class WebKit. Traces and screenshots are retained on failure; there are no
automatic retries. Generated reports stay out of version control.

`pnpm i18n:check` compares the three catalogues (same keys, no empty value) and fails on
keys the source never reads; see [internationalisation](i18n.md#checks).

### Quality gate

The gate runs on GitHub Actions for every pull request to `main` (see
[continuous integration](#continuous-integration) below and [decisions](decisions.md)).
The same checks run on one machine through `scripts/verify.ts`, which runs independent
checks in parallel, prints only the output of failing steps and keeps full logs in
`.verify/`. Locally, use the quick commands while working and `pnpm verify` when CI is
unavailable or a failure needs reproducing:

| Command                    | What runs                                                                                                                     | Typical time (8 GB laptop) |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `pnpm test:related`        | Unit and integration tests that import a file changed since `main`, without coverage (development checkpoints only)           | seconds to ~2 min          |
| `pnpm check`               | Types, lint/format, translations, unit coverage, integration, high/critical audit, in parallel                                | ~3 min                     |
| `pnpm verify`              | `pnpm check`, then the production build, the full mobile Chromium and WebKit browser suite, then the monitoring privacy suite | ~17–20 min                 |
| `pnpm verify --lighthouse` | Also the Lighthouse budgets against the local build (public-page work)                                                        | +4–14 min                  |
| `pnpm verify --resume`     | After fixing a failure: reruns only what failed, never ran, or depends on a changed file (see below)                          | from seconds               |
| `pnpm smoke:production`    | After a merge: waits for the deployment, runs the production smoke suite, rolls back on failure                               | ~2 min                     |

Requirements: Node 24, the Docker test Postgres running (`TEST_DATABASE_URL`) and the
Playwright browsers installed (`pnpm exec playwright install chromium webkit`). WebKit
needs macOS 15.4 or newer. Browser tests default to two workers against one server.
Use `nice -n 10 pnpm verify --lighthouse --low-resource` when sharing an 8 GB
machine with other work. This serializes static checks and uses one Vitest worker
and one Playwright worker per suite. The full gate also checks public prerender
entries, compressed initial scripts and zero database statements on repeat visits
to a warm public route. Coverage and thresholds stay the same in this mode.
While fixing a browser failure, rerun the affected spec or use
`E2E_WORKERS=2 pnpm exec playwright test --last-failed`.

#### Continuous integration

`.github/workflows/quality-gate.yml` runs on every pull request to `main` (and by hand
from the Actions tab). Its jobs run in parallel on GitHub's standard Linux runners, free
because the repository is public:

| Job                                       | What runs                                                                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Static checks, unit and integration tests | `pnpm check` (the local gate script) against a Postgres service                                                                   |
| Production build                          | `pnpm build` with the test configuration, the prerender and route-bundle checks; the build is shared as a file                    |
| Browser tests (1/8 … 8/8)                 | The mobile Chromium and WebKit suite in eight Playwright shards against that build, each with its own database                    |
| Lighthouse budgets (1/5 … 5/5)            | `scripts/ci/runtime.ts` with `LIGHTHOUSE_SHARD`: every fifth public page each; shard 1 also checks zero statements on warm routes |
| Monitoring privacy and deferred loading   | `pnpm test:observability` (builds its own preview-configured app)                                                                 |
| Quality gate                              | Passes when every job above passed; the one check the `main` ruleset requires                                                     |

The browser, Lighthouse and monitoring jobs run inside Playwright's official image
(`mcr.microsoft.com/playwright`, at the `@playwright/test` version read from
`pnpm-lock.yaml`, so dependency updates move it too), so no job installs browsers or
system packages. Their Postgres service is
reached through `scripts/ci/with-postgres.mjs`, which forwards `127.0.0.1:5432` to it, so
the test helpers' loopback-only rule stays intact.

A pull request that changes only documentation (Markdown, `docs/`, `.github/` other than
workflows and actions, `.husky/`) skips every job except the final **Quality gate**,
which then passes. A new push cancels the run of the previous commit. Failure evidence
(Playwright report and traces, `.verify/` logs, Lighthouse reports) is uploaded only when
a job fails and kept three days. A flaky failure is rerun with "Re-run failed jobs" (or
`gh run rerun <run> --failed`), which repeats only the failed shard; report the test
instead of raising its timeout.

The jobs read test-only values from repository secrets: the Cloudinary development keys
for the media journeys, and the `CI_QR_*` and `CI_VAPID_*` key pairs (generated with
`scripts/generate-qr-keys.ts --kid ci` and `scripts/generate-vapid-keys.ts`, used by no
deployment). Pull requests from forks get no secrets and need the owner's approval
before any workflow runs.

#### Related tests

`pnpm test:related` compares the working tree (committed, staged, unstaged, untracked
and deleted files) with `main` and passes the changed files to `vitest related`, which
runs every unit and integration test that imports one of them, directly or through
other modules. Integration tests import the code they test, so they are selected the
same way. What the import graph cannot see runs everything: manifests and the lockfile,
`tsconfig.json`, `vitest.config.mts`, the test setup files, migrations, and deleted or
moved files. A documentation-only change runs nothing. It runs without coverage
(coverage is measured on the complete unit suite by `pnpm check`), and it does not see
`.env.local`. Integration tests need the Docker test Postgres. Use it with `pnpm
typecheck` and `pnpm lint` (both cached by their tools) at checkpoints; it replaces
neither `pnpm check` nor `pnpm verify`.

`pnpm lint` skips what git ignores: Prettier sees git's file list, and the ESLint config
reads `.gitignore` and, when it exists, the machine's own `.git/info/exclude` (local tool
folders, scratch scripts in ignored output folders).

#### Reusing passed checks

Every gate run records the checks that passed in `.verify/results.json`, under a hash
of their inputs (`scripts/gate/inputs.ts`): the content and path of each repository file
the check depends on, the lockfile and manifests, the gate's own code, the UTC date, the Node version
and OS, local `.env*` files, the environment variables the repository names, the exact
command, and, for checks that use them, the test database server version and the
installed browser binaries. A plain `pnpm check` or `pnpm verify` reuses nothing and
runs every check, as before.

`pnpm verify --resume` (or `pnpm check --resume`) skips a check only when a pass with
exactly the current key is recorded, and runs everything else. Its `PASSED` therefore
means every check passed for the complete current source state, some of them in an
earlier run. Rules:

- Failures are never reused; a failed check, a check that never ran and a check whose
  inputs changed run again.
- Inputs are deliberately wide: types, translations and unit/integration tests depend on
  every file except documentation (browser-only test files excepted for unit and
  integration); lint/format depends on every file; the build depends on everything
  except tests, test tooling and documentation.
- Journeys share one seeded database in a run, so a spec's result can depend on what
  every other spec writes. Every browser result is therefore keyed by the whole suite:
  all of `tests/e2e/` (every spec, helper and fixture), the database seeding helpers in
  `tests/helpers/`, `playwright.config.ts` and the build inputs (including migrations and
  seed data). A change to any of them reruns every spec, in one run. Results are kept per
  spec file only so that a rerun with unchanged inputs (a flaky or environmental
  failure) reruns just the spec files that failed; such a pass is flagged.
- A change to the gate itself, its selection logic, the dependencies or the test
  infrastructure (Vitest and Playwright configuration, test setup files, the test
  database helper, the browser-server and seeding scripts, `lighthouserc.cjs`,
  `tsconfig.json`; see `isGateInfrastructure` in `scripts/gate/inputs.ts`) makes
  `--resume` run everything once. Reuse resumes only after a fresh run (nothing reused)
  passed every check with that infrastructure, so such a change is never validated by
  results recorded before it.
- The build is reused only when it passed with these inputs and, if a later check needs
  its output, `.next/gate-build.json` and `public/sw.js` show that `.next` still holds
  exactly that build; otherwise it rebuilds.
- A run that is interrupted, or during which any repository file changes (even if
  restored), keeps nothing that finished afterwards and cannot pass.
- A check that passes with inputs that failed before is marked "possibly flaky" in the
  summary; report it. The failing log is kept as `.verify/<check>.failed.log`.
- Every result holds only on the UTC day it was recorded, because tests read the clock
  (reminder windows, "this month", fixtures relative to today); the next day everything
  runs again.

The summary (`.verify/summary.txt`) starts with the verdict, the duration, what ran in
this run (`fresh: N checks, N tests`) and what was reused (`reused: N checks, N of M
browser spec files`, or `none`), and the revision. Each check then shows `pass` or `FAIL`
(ran now), `reused` (passed in an earlier run with identical inputs) or `not run`, with
its time, test count and notes. `.verify/history.jsonl` keeps one line per run. Use
`pnpm verify` (without `--resume`) when in doubt.

Heavy runs on one machine never overlap: before its first check runs, the gate takes
`~/.cache/dev-gate.lock` (shared with other local projects whose gate uses the same file
and format) and waits, naming the holder, while another verification holds it. A lock
left by a process that no longer runs is replaced; an unreadable one is never removed
automatically. `pnpm check` and `pnpm verify` load TypeScript in-process
(`node --import tsx`), so Ctrl-C always reaches the gate, which stops its checks, writes
`INTERRUPTED` and releases the lock. A gate killed outright (`kill -9`, a crash) cannot
stop its checks; stop them by hand.

Browser journeys run in parallel against one shared test database, so a journey that
changes shared fixture rows must not change what other journeys read (use its own rows
or a field only it reads). The media journeys upload to the Cloudinary `dev/` folder
with the development keys from `.env.local` (repository secrets in CI) and delete what
they create.

Dependabot opens grouped npm update PRs weekly on Mondays at 06:00 UTC; the quality
gate runs on them like any pull request. Workflows started by Dependabot read only
Dependabot secrets, so the test values above must be stored there too
(`gh secret set <name> --app dependabot`). Major updates of `@types/node`, `typescript` and
`eslint` are ignored because each needs a planned migration; upgrade them by hand on a
dedicated branch. See [deployment](deployment.md).

### Merge policy

The repository is public on GitHub Free. A ruleset on `main` requires a pull request
whose **Quality gate** check passed, and rejects force pushes and branch deletion.
Merges are squash-only and merged branches are deleted automatically. After a merge, run
`pnpm smoke:production`. Nobody bypasses the ruleset. If GitHub Actions itself is down,
the owner may set it to "Disabled" in Settings → Rules for one merge, after `pnpm
verify` passed locally on the final tree, and enable it again right after. Secret
scanning with push protection is on; pull requests from forks need the owner's approval
before a workflow runs.

## Database infrastructure

The Neon project `events-platform` uses AWS Frankfurt (`aws-eu-central-1`) and
Postgres 17. Its primary branch is `production`; local work uses `development`.
Both use fixed 0.25 CU compute and automatic suspension after five idle minutes on
the Free plan. Vercel functions are configured for `fra1`.

Keep the development branch's pooled `DATABASE_URL` and direct
`DATABASE_URL_UNPOOLED` in ignored `.env.local`. Connection retrieval must write
directly to that file without printing credentials. Never use production for local
work, and never point `TEST_DATABASE_URL` at Neon. Production migrations run in the
Vercel production build (see [deployment](deployment.md)).

## Database workflow

Use the pooled development URL for the application and a direct URL for CLI commands.
For Neon URLs set `sslmode=verify-full` to keep explicit certificate verification.
The Drizzle config loads `.env.local`, then `.env`, preserving shell values. Build
and default liveness need only the app variables; actual database access requires
`DATABASE_URL`. Database commands require `DATABASE_URL_UNPOOLED` and reject pooler hosts.

```sh
pnpm db:migrate          # apply committed migrations to development
pnpm db:seed             # safe to repeat; taxonomy everywhere, demo catalogue only in development/preview
pnpm db:generate         # after a schema change; review the generated SQL
pnpm db:studio           # local database browser; development only
```

The schema lives in `src/db/schema/`; committed SQL and snapshots live in
`src/db/migrations/`. Never edit an existing committed migration. Add extensions with
custom SQL in a new migration; the initial migration installs supported `pg_trgm`.
Migration and seed failures report a generic message instead of driver errors that
could contain credentials. Verify the direct URL, connectivity and SQL locally without
printing the URL. Never use `drizzle-kit push` or run local commands against production.

Runtime reads and writes use `db` from `src/db/index.ts`; multi-step writes use
`withTransaction`. Do not create a new application pool in a route or feature.
`GET /api/health` never queries Postgres. Post-deployment smoke explicitly calls
`/api/health?db=1`, which reads the migrated metadata table and returns 200 or a generic
503, always with `Cache-Control: no-store`; malformed database flags return 400.
This readiness URL wakes Neon, so normal uptime checks use the default liveness URL.

The driver is `pg` over TCP for Fluid compute. Drizzle Kit and `tsx` run only as
development tools; esbuild installation is explicitly allowed for them.
`@vercel/functions` is pinned to 3.11.1 because the next release was inside the
package manager's release-age waiting period when selected. No age-policy exceptions
are configured. Preview branches and production migration automation are configured; see [deployment](deployment.md).

## Monitoring checks

Run `pnpm test:observability` to build with synthetic monitoring configuration and
exercise the enabled SDKs against intercepted hosts in both mobile browser engines.
The tests verify privacy and deferred loading without needing a service account.
The home page reads cached events at request time, so the server uses
`TEST_DATABASE_URL`; migrate and seed it first (running `pnpm test:e2e` does both, as
`pnpm verify` does in the preceding phase).
It builds into `.next-preview` (`NEXT_DIST_DIR`), so the test build in `.next` and both
build caches survive; it still rewrites `public/sw.js`, which the gate detects before
reusing the test build. Development and test telemetry remain off
even when local service keys are present. Provider configuration and live delivery
verification are described in [observability](observability.md).

## Authentication development

See [authentication](authentication.md) for secrets, test Turnstile keys, mailbox
access, schema regeneration and administrator provisioning. Local browser tests now
require `TEST_DATABASE_URL` and run against that disposable database; they do not use
the development database. Full preview journeys require isolated test mode and matching
preview credentials. Production rejects test mode at startup.

For local machines with limited RAM, `VITEST_MAX_WORKERS=1 pnpm check` bounds workers
without changing tests or timeouts. Use one worker for the full command so integration
fixtures remain serial. Browser loading checks use the existing developer skeleton
page with `?slow=1`; all developer pages return 404 in production.

When a CSS change does not appear in the production build, stop the local server and
remove generated `.next` output before rebuilding. Verify the actual browser result;
the reference page checks the default button's 54 px height. Preserve browser failure
reports outside the checkout before rerunning lint, since reports may contain bundled
JavaScript.

## Profile development

See [profiles](profile.md) for validation, account routes and data access. Profile
and preference fields are generated from Better Auth additional fields; regenerate
with `pnpm db:auth-generate`, then use `pnpm db:generate` for additive migrations.
The code input shared by sign-in and email changes lives in
`src/components/forms/verification-code-input.tsx`. Keep its single native input,
grouped paste and explicit confirmation behavior.

Run `pnpm test:e2e tests/e2e/profile.spec.ts` for the French/Arabic account journeys,
including private interests, preference persistence and code-verified email changes.
The authentication suite covers onboarding from a real sign-up and safe return paths.
Use the disposable local test database or isolated preview credentials. Screenshot
fixtures must contain synthetic data only. No additional environment variables are needed.

The local profile browser journeys use a separate synthetic client IP from the
sign-in/code-entry journeys. The complete two-engine suite otherwise sends 22 codes
from one test-runner address and correctly hits the 20-per-hour product limit.
Production limits, rate-limit assertions and gate checks remain unchanged.

## Performance gates

`pnpm verify --lighthouse` serves the local production build with the browser fixtures
and runs `pnpm test:lighthouse` against it. It audits home, calendar and an event in
French and Arabic. Run it for any change to public pages, layouts, fonts, images or
client JavaScript. Reports are written to `lighthouse-reports/` and `.lighthouseci/`.
`BASE_URL=<url> pnpm test:lighthouse` audits any other seeded deployment.
See [SEO](seo.md) for thresholds, preview crawlability and field INP interpretation.

## Security checks

Install Gitleaks on development machines before committing. The pre-commit hook scans
staged changes with fully redacted output. Run `pnpm exec tsx scripts/security-inventory.ts`
to compare the entry points with the [security review](security-review.md). Register
each new Server Action and HTTP method in the integration access matrix and record its
authorization and validation.
