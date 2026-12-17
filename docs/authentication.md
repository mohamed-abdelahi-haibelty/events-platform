# Authentication and authorization

Status: **Built**. One email-code flow creates an account or signs in an existing
account in French, Arabic and English. Profile completion and account preferences are
built; approved organizer ownership and event management checks are built.
Event staff grants and account administration screens are planned.

## Sign-in flow

`/fr/connexion`, `/ar/sign-in` and `/en/sign-in` ask for an email and a managed
Turnstile challenge. The next screen accepts a six-digit code, valid for ten minutes
and three attempts.

The screen (`src/features/auth/components/sign-in-form.tsx`, layout in
`src/app/[locale]/(auth)/layout.tsx`):

- **Brand.** On phones a compact ink tile with the mascot and "one account, every event"
  sits above the form, and the three benefits (`AuthBenefits`) follow it; from `lg` the
  same content is the left brand panel. The title says sign-in, and the line under it
  says the same code creates a new account.
- **Address step.** The email field has a mail icon and a placeholder. On blur, an address
  one or two letters away from a common provider (`gmial.com`) gets a "Did you mean …?"
  link that fixes it (`suggestEmail` in `src/features/auth/lib/email-suggestion.ts`).
- **Security check.** The sign-in widget uses Turnstile's `interaction-only` appearance:
  it stays hidden unless Cloudflare needs the person to act. The send button is never
  disabled for it; pressed before the token arrives, it shows "Security check…" and sends
  as soon as the token does. A failed challenge or a blocked script shows an alert with a
  retry, which renders a fresh challenge.
- **Code step.** The code card replaces the address step, which shrinks to a chip with
  the address and a "Change" button. The card names the address the code went to. Under
  it are a hint to check spam and the Promotions tab, and the resend link with its
  60-second countdown.
- **Refusals and success.** A refused or expired code tints the six boxes, shakes them
  (unless reduced motion is on) and selects the digits so typing replaces them; the tint
  clears as soon as the digits change. A successful code shows the mascot and "Your
  workspace is ready." for under a second, then opens the destination. Codes are hashed in the verification table, single-use and sent
  immediately through `sendNow`. New or incomplete accounts complete a profile and then
  choose optional private interests before returning to their destination. Completed
  accounts go directly to their destination. See [profiles](profile.md) for onboarding,
  preferences, email changes and validation. Authentication emails use the saved account language, including before profile
  completion. Sign-up records the initial language. Requests return the
  same result for new and existing addresses. Provider failures return `EMAIL_DELAYED`.

Code entry uses six borderless boxes driven by one accessible text input. The active
box has a lime background and an ink caret; filled boxes have no outline. Focus moves
to this field after a successful code request. Native selection, arrows, deletion,
numeric keyboards and one-time-code autofill stay available, including in Arabic.
Pasting a grouped email code removes spacing and direction marks before the six-digit
limit is applied. A complete code replaces the field; a partial paste edits the current
selection. Entry does not submit automatically: the user still confirms the code.

Examples with sample digits: [French mobile](images/authentication/code-entry-360-fr.png),
[Arabic mobile](images/authentication/code-entry-360-ar.png),
[French desktop](images/authentication/code-entry-1280-fr.png) and
[Arabic desktop](images/authentication/code-entry-1280-ar.png).

The optional `next` accepts only local paths. Absolute URLs, protocol-relative URLs,
backslashes, control characters and encoded variants are rejected. Account navigation
keeps the neutral account label; visiting it while signed out opens sign-in. Without
`next`, an administrator lands on `/admin` and everyone else on their profile. Successful
sign-in and sign-out use a full navigation to clear retained form and router state.
Sign-out controls remain disabled until browser handlers are ready, so streamed HTML
cannot accept a click that would be lost before hydration.

`src/features/auth/actions.ts` owns code requests and redemption through validated
Server Actions. `/api/auth/[...all]` exposes only health and session reads; raw POST
endpoints are closed, so callers cannot bypass Turnstile, rate limits or audited
account operations. The Better Auth client lives in `src/lib/auth/client.ts`; use the
application actions for mutations.

## Configuration

| Variable                         | Purpose                                                                          |
| -------------------------------- | -------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`             | Random secret of at least 32 characters; separate per environment                |
| `BETTER_AUTH_URL`                | Trusted origin locally and in production; production requires HTTPS              |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Browser widget key; real production widget restricted to the deployment hostname |
| `TURNSTILE_SECRET_KEY`           | Server-side verification secret                                                  |
| `INITIAL_ADMIN_EMAIL`            | Existing, verified, unsuspended account to promote with the seed command         |
| `E2E_TEST_MODE=1`                | Test-mailbox transport for an isolated non-production deployment only            |

Vercel previews derive their trusted origin from `VERCEL_URL`. Hosted builds require
authentication and Turnstile secrets; production rejects test keys. Local development
uses Cloudflare's published test keys when absent. Set a local authentication secret,
run migrations, and use the development mailbox to read the email code. Never log or
publish mailbox contents. Production refuses `E2E_TEST_MODE=1` or `true` at startup.

The production sender must be verified in Resend. Production sends from
`noreply@events.mr`, a verified domain, so any address can receive codes. See
[email setup](email.md).

## Sessions and permissions

Better Auth 1.7.22 uses the Drizzle adapter, email OTP, admin and Next.js cookies
plugins. Sessions last seven days and refresh after one day. The encrypted cookie
cache lasts five minutes. HTTPS cookies have `__Host-` names, `Secure`, `HttpOnly`,
`SameSite=Lax`, path `/` and no Domain attribute. The library's automatic secure-name
prefix is disabled because explicit `__Host-` names already supply it; the Secure
attribute remains enabled on HTTPS.

`getSession()` is memoized within the React request. Cached sessions avoid session-table
queries, but an indexed user lookup reads the current role, suspension and revocation
time. This makes bans, role changes and sign-out-everywhere effective immediately.
A local sign-out clears this browser's cookies and deletes its session. Global sign-out
records a user revocation time and deletes all sessions in one transaction.

Use `requireUser()` or `requireAdmin()` in every private query and action. Layout
checks protect account, organizer, administrator and scanner pages; proxy cookie
presence redirects are only an optimization. Protected responses are private/no-store.
The pure `can()` function contains the currently decidable permission cells. Organizer ownership and event-management guards now enforce approved ownership;
admins may manage organizer-less seeded events. Scan capabilities remain denied.
See [event authorization](events.md#authorization-and-reads).
Administrators do not gain organizer registrant-export or check-in rights.

`writeAudit(tx, entry)` requires the mutation's transaction. Metadata accepts bounded
counts, related IDs and, for administrator decisions, the written reason (at most 1,000
characters); nothing else. Suspension and administrator promotion write audit records
in the same transaction; suspension also revokes sessions. The audit API is append-only.
Actor identifiers have no foreign key so future account anonymization can preserve the
history. Phone verification has a disabled typed interface and no user-facing UI.

## Limits and maintenance

`consumeRateLimit` uses a conditional PostgreSQL upsert in UTC fixed windows. Keys
contain HMAC hashes, never raw addresses. Code requests consume the IP budget first,
verify Turnstile, then consume the email cooldown and hourly budget. Each form has its own
Turnstile action (`sign-in`, `organizer-application`): the shared widget
(`src/components/turnstile.tsx`) and `passesBotCheck(token, action)` in
`src/lib/auth/bot-check.ts` must use the same one, so a token from one form is refused by
another. Failed bot checks
cannot exhaust someone else's email allowance. Defaults in `AUTH` are 20 requests per
IP per hour, five per email per hour, and one per email per 60-second window. The UI
waits a full 60 seconds; server fixed windows can cross a minute boundary sooner.
Redemption has a separate 30-per-IP/minute budget in addition to three attempts per code.
Better Auth's HTTP limiter is configured separately; internal API calls need the
application limiter because they do not run HTTP middleware.

The existing daily cron purges expired verification and rate-limit rows after two days,
in batches of at most 1,000 per table. No additional schedule or service is required.

## Schema and initial administrator

Never edit `src/db/schema/auth.ts` manually. Regenerate with `pnpm db:auth-generate`,
format, then run `pnpm db:generate` and review the migration. Library-owned tables use
text IDs containing application UUID v7 values and UTC timestamps without time zone,
an explicit exception to application UUID/timestamptz columns. Application `rate_limits`
and `audit_log` follow the regular schema conventions.

After the intended administrator has signed in and verified their email, set
`INITIAL_ADMIN_EMAIL` and run `pnpm db:seed-admin` against development or preview.
It is idempotent, refuses missing/unverified/suspended accounts, and audits promotion.
Production invocation is permitted only in the merge pipeline, never from a laptop;
configure the email and an explicit pipeline seed step when provisioning that account.
The command does not invent an account or grant a role based on an unverified address.

## Testing and privacy

`pnpm test:e2e` starts the production build against the disposable loopback test database,
migrates it and clears its fixtures. It never clears development or preview databases.
The direct mailbox helper requires non-production test mode; no HTTP endpoint exposes
codes. Shell fixtures create authenticated sessions; the dedicated authentication
journeys exercise the real form, challenge and email-code exchange.

For full preview journeys, use an isolated preview with `E2E_TEST_MODE=1`, its
`DATABASE_URL`, its matching `BETTER_AUTH_SECRET`, and `BASE_URL`. Keep runner secrets
in a private environment file. Remove branch-specific test settings when the preview
is retired. Normal preview email remains allow-listed outside test mode.

Authentication emits only `sign_in_started`, `sign_in_code_sent`, and
`sign_in_completed`, each with locale only. Better Auth diagnostics and Next.js
Server Function argument logging are disabled. The shared logger redacts credential
keys, Sentry uses its outbound allowlist, and analytics rejects extra properties.

## Account administration

The administrator console uses the same Better Auth ban and session fields as sign-in.
Suspension updates the revocation watermark and removes sessions. Reactivation
clears the ban and keeps old sessions revoked. Role changes take effect on the next
authorized request. The Better Auth session endpoint also checks current account
state before returning a cached session. See [administrator console](admin.md).
