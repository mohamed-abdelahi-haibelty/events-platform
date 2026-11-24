#!/usr/bin/env bash
set -euo pipefail
umask 077

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

[[ $# == 2 && "$2" == /* ]] || fail "Usage: scripts/database-backup.sh dump|restore /absolute/archive.cms"
archive=$2
certificate=${HEC_BACKUP_CERT:?Set HEC_BACKUP_CERT to the recovery certificate path}
openssl_bin=${HEC_OPENSSL_BIN:-openssl}

case "$1" in
  dump)
    [[ ! -e "$archive" && ! -L "$archive" ]] || fail "Backup archive already exists"
    encrypted=$(mktemp "${archive}.partial.XXXXXXXX")
    trap 'unlink "$encrypted"' EXIT
    if ! PGSERVICE=hec-backup-source PGOPTIONS="-c default_transaction_read_only=on" \
      pg_dump --no-password --format=custom --no-owner --no-privileges 2>/dev/null |
      "$openssl_bin" cms -encrypt -aes-256-gcm -binary -stream -outform DER \
        -out "$encrypted" "$certificate" 2>/dev/null; then
      fail "Database backup failed. Check the read-only service, certificate and storage."
    fi
    ln "$encrypted" "$archive" || fail "Unable to publish encrypted archive"
    printf '%s\n' "Encrypted database backup created."
    ;;
  restore)
    [[ -f "$archive" && ! -L "$archive" ]] || fail "Backup archive is missing"
    recovery_key=${HEC_BACKUP_KEY:?Set HEC_BACKUP_KEY to the recovery private key path}
    : "${HEC_BACKUP_KEY_PASSWORD:?Load the recovery key passphrase into the process environment}"
    encrypted=$(mktemp)
    trap 'unlink "$encrypted"' EXIT
    cp "$archive" "$encrypted"
    decrypt() {
      "$openssl_bin" cms -decrypt -binary -inform DER -in "$encrypted" \
        -recip "$certificate" -inkey "$recovery_key" -passin env:HEC_BACKUP_KEY_PASSWORD
    }
    # Authenticate the full ciphertext before passing any plaintext to PostgreSQL.
    if ! decrypt >/dev/null 2>&1; then
      fail "Archive authentication failed. Check the archive and recovery key."
    fi
    target_state=$(PGSERVICE=hec-restore-target psql --no-password --no-psqlrc \
      --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 --command="
        select current_database() like 'hec_restore_%'
          and not exists (
            select 1 from pg_catalog.pg_namespace
            where nspname not in ('public', 'information_schema') and nspname not like 'pg_%'
          )
          and not exists (
            select 1 from pg_catalog.pg_class as c
            join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
            where n.nspname = 'public'
          )" 2>/dev/null) || fail "Could not verify the recovery database"
    [[ "$target_state" == t ]] || fail "Restore requires a new, empty hec_restore_* database"
    if ! decrypt 2>/dev/null |
      PGSERVICE=hec-restore-target pg_restore --no-password --dbname="" --single-transaction \
        --no-owner --no-privileges 2>/dev/null; then
      fail "Restore failed. Inspect the isolated recovery database using a restricted console."
    fi
    printf '%s\n' "Database archive restored to the isolated recovery database."
    ;;
  *) fail "Unknown database backup command" ;;
esac
