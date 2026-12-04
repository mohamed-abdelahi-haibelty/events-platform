# Operations runbook

## Incident response

1. Record the UTC start, affected area, deploy SHA from `/api/health`, and the first
   known working SHA in the private incident record. Use request IDs, route templates
   and error codes. Keep user data and credentials in their authorized systems.
2. Check Vercel deployment status and liveness, then `/api/health?db=1` for database
   readiness. Check the daily job, email queue age, and applicable provider dashboards.
3. Contain the incident. Suspend an abusive account or organizer through administration,
   or unpublish the affected event. Revoke a compromised provider credential if active
   use is suspected. Record the scope and notify the project owner through the private
   operations channel.
4. Restore service, run the deployment smoke, and record event-state and queue checks.
   For a suspected personal-data incident, preserve the minimum evidence and involve
   the owner and legal contact promptly. The owner handles notification decisions.
5. Record the timeline, corrective action and owner. Close the incident after monitoring
   confirms recovery.

## Roll back application code

Open the production deployment list in Vercel and select the previous healthy deployment.
Use Vercel’s instant rollback after the owner authorizes the incident action. The
production smoke command rolls back to the deployment recorded before the merge went
live when its post-merge checks fail, and confirms production serves another commit. Confirm the serving SHA, readiness, and smoke assertions.
Committed migrations stay applied. Use a compatible application revision or fix forward
through the normal merge flow. [Deployment operations](deployment.md)

## Bypass the Cloudflare proxy

1. Compare the public `/api/health` response and a direct Vercel response for the
   custom hostname. Check Vercel's public origin certificate for both names before
   bypassing Cloudflare. A Cloudflare 525 or 526 points to the TLS connection
   to Vercel. A Cloudflare cache HIT for HTML points to edge cache configuration.
2. With the owner's approval, set the apex A record and `www` CNAME to DNS only in
   Cloudflare, or run `pnpm cloudflare:setup --dns-only`. Leave the nameservers
   and email DNS records in place.
3. Once DNS resolves to Vercel, check HTTPS, the `www` redirect, `/api/health?db=1`,
   the pre-launch gate when enabled, sign-in and scanner access. The app continues
   to use Vercel's client address on direct requests.
4. Fix the Cloudflare rule or TLS issue, run `pnpm cloudflare:setup --apply`, and
   restore proxying with owner approval using `pnpm cloudflare:setup --proxy`.
   Run `pnpm smoke:production` against the proxied domain. Vercel rollback affects
   the application deployment. DNS and Cloudflare rules have their own recovery steps.

## Recover Postgres

### Point in time

1. Confirm the project, source branch, desired UTC timestamp and available restore
   window in Neon. Get the owner’s approval before changing the production branch or
   connecting production recovery data to an application.
2. Inspect a recovery branch at that point inside the restricted recovery environment.
   Keep provider credentials and outbound email, analytics and cron disconnected.
3. Verify migration history, application invariants, critical row counts and the
   incident-specific records. For a production cutover, get the owner’s approval for
   the recovery point and reconcile writes after it. Confirm backup and rollback
   coordinates before switching connections.
4. Restore or cut over as approved, check readiness and smoke, and remove the temporary
   recovery resources after the owner confirms the evidence is sufficient.
   [Neon instant restore](https://neon.com/docs/postgres/backup-restore/branch-restore)

### Weekly encrypted backups

Vercel calls `/api/cron/backup` at 04:00 UTC on Sundays. The job reads a repeatable-read
snapshot from the direct Neon endpoint using a dedicated read-only login. It streams
Postgres COPY text for application tables, gzips it and encrypts it to the client’s
public age recipient before multipart upload to the private `events-backups` Blob
store. The store keeps the newest eight weekly archives. The backup status records
attempt time, outcome and the last successful timestamp and byte count. The Monday
usage email flags a failed run or an archive older than eight days.

Vercel production uses `BACKUP_DATABASE_URL`, `BACKUP_AGE_RECIPIENT` and the store’s
`BLOB_READ_WRITE_TOKEN`. The regular cron uses `CRON_SECRET`. An authorized operator
can trigger the same idempotent route with the backup-only `BACKUP_TRIGGER_SECRET`.
The encryption identity is held in the client’s non-syncing Keychain, service
`events.mr.production-backup`, account `age-recovery-key`. The trigger secret has
its own entry, account `backup-trigger`.

### Restore an encrypted archive

1. Download the encrypted archive through the private Blob store. Create a new
   `hec_restore_*` database on an isolated Neon recovery branch. Use the migration revision
   identified in the archive and apply that schema to the empty database.
2. Configure an owner-only libpq service file outside the checkout
   (`PGSERVICEFILE`), with the isolated target named `hec-restore-target`.
   Use the direct Neon endpoint and TLS. Keep production, outbound email and cron
   disconnected from the recovery target.
3. Pipe the recovery identity from its private store into the restore utility.

   ```sh
   security find-generic-password -w -s events.mr.production-backup -a age-recovery-key |
     pnpm exec tsx scripts/restore-backup.ts /absolute/path/events-YYYY-WWW.sql.gz.age
   ```

4. The script authenticates the stream and checks the migration revision before restore.
   COPY runs in a single transaction and verifies each table’s row count against
   the archive. Check the recovery point and remove the temporary recovery branch
   after recording the result.
   [PostgreSQL COPY](https://www.postgresql.org/docs/17/sql-copy.html), [age](https://github.com/FiloSottile/age)

## Rotate credentials

Get owner approval for production rotations. Provision replacements in preview first,
verify the workflow, confirm the rollback revision, and move one provider at a time.
Keep secrets in scoped environment variables and the recovery vault. For providers
that support overlap, observe a healthy deploy with the replacement before revoking
the predecessor. A compromised key follows the incident containment timeline.

| Credential                    | Rotation and verification                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| QR signing                    | Generate a new Ed25519 pair with a new key ID using `scripts/generate-qr-keys.ts`. Deploy both public keys to browsers and workers first, then change the signing ID and private key. Refresh a scanner manifest online before the drill. Verify that an old token and a newly issued token both validate on the intended event. Retire the old public key after affected events are over and outstanding offline scanners have synced. |
| Better Auth                   | Set a new `BETTER_AUTH_SECRET` in the target environment and deploy. Expect existing session signatures and application links derived from the previous secret to expire. Verify that email OTP, sign-out, fresh-code export, and reminder preferences work with freshly issued links. Schedule the transition for a quiet period and account for the new rate-limit bucket keys.                                                       |
| Neon                          | Provision a replacement scoped database role with equivalent grants and update pooled runtime and direct migration connection variables as applicable. Verify readiness, write access through normal flows, and the next migration. Rotate the backup role independently and run a backup before revoking its old credentials.                                                                                                          |
| Resend                        | Create a send-only key scoped to the verified sending domain. Switch `RESEND_API_KEY`, verify an allowlisted preview message, then check production delivery from the outbox and provider dashboard. Rotate account-management credentials separately.                                                                                                                                                                                  |
| Cloudinary                    | Provision replacement API credentials, update the server key pair, and check signed upload and authenticated download. Allow active upload forms to finish before cutover. An in-flight attachment issued with the previous secret requires a fresh upload.                                                                                                                                                                             |
| Turnstile                     | Use the replacement widget site key and secret as a pair. Verify sign-in, organizer applications and sponsor inquiries on the configured host.                                                                                                                                                                                                                                                                                          |
| Sentry and PostHog            | Rotate ingress and management credentials separately. Verify provider receipt using synthetic events. Check the deployed source map release in Sentry, and confirm PostHog’s IP discard and anonymous capture settings.                                                                                                                                                                                                                 |
| Vercel, GitHub and Cloudflare | Replace operator tokens in the owner’s vault and any scheduler. Verify deployment read access, repository access or scoped DNS access respectively, then revoke the previous token.                                                                                                                                                                                                                                                     |
| Cron and launch gate          | Replace `CRON_SECRET`, `BACKUP_TRIGGER_SECRET` or `LAUNCH_ACCESS_KEY` in its specific environment, redeploy, and verify the next authorized cron or preview-device grant. Expect old device grants to expire after a launch-key change.                                                                                                                                                                                                 |
| Web Push                      | Stage VAPID replacements and communicate re-enrollment if a new public key is required. Verify an actual push on Android Chrome and installed iOS before retiring the old pair.                                                                                                                                                                                                                                                         |
| Backup encryption             | Put the next public age recipient in Vercel, take and restore a test archive, and keep earlier recovery identities until their archives expire.                                                                                                                                                                                                                                                                                         |

## Abuse and personal-data requests

- For an account, open **Accounts** in administration and suspend it with a reason.
  Suspension revokes sessions. For an organizer, use the verification decision screen.
  Existing event-day operations remain available for published events when only the
  organizer relationship is suspended. Use event moderation to unpublish an abusive
  event. Record reasons in the appropriate audited action.
- For a manual access, correction or deletion request, verify the requester using the
  owner’s approved process. Enter the request in **Data requests**, select the channel,
  and track it to closure. Use the audit-backed requester view, update only authorized
  snapshots through the correction action, and provide exports through the account’s
  fresh-code flow. Avoid emailing a dataset. Follow the 30-day operational default
  until counsel confirms the applicable requirement. [Personal-data requests](privacy.md)

## Contacts and escalation

Use the private operations contact list maintained by the project owner. The owner
coordinates incidents, database recovery approval, abuse decisions and legal escalation.
Use the existing Vercel, Neon, Cloudinary, Resend, Cloudflare, Sentry and PostHog project
dashboards for provider support. Send security reports to the agency contact configured
for the application.

## Restore drill evidence

On 2026-11-24 the production-format COPY, gzip and age pipeline exported the
synthetic fixture database in 1 second. The restore command applied the archive
on a newly migrated database in an isolated Neon branch and checked every
table’s row count. The restore took 14 seconds, including authentication and
schema verification. The temporary branch was deleted after the drill.
