#!/usr/bin/env bash
#
# db-backup.sh — Ad-hoc Prod-Dump via supabase CLI.
#
# Writes two files into ./backups/:
#   <timestamp>_<label>.data.sql     (data-only INSERT statements)
#   <timestamp>_<label>.schema.sql   (schema including RLS/triggers)
#
# Timestamp format: YYYY-MM-DD_HH-MM-SS (ISO, sortable).
# Label is optional, defaults to "snapshot".
#
# Usage:
#   npm run db:backup                          # → 2026-04-19_10-30-15_snapshot.*.sql
#   npm run db:backup -- pre-r39               # → 2026-04-19_10-30-15_pre-r39.*.sql
#   bash scripts/db-backup.sh pre-something    # same, without npm wrapper
#
# The backups/ directory is gitignored, so dumps never leave the machine.
# For off-machine safety, re-upload via `npx tsx scripts/backup-upload.ts <file>`
# which puts them into the `system-backups` Supabase Storage bucket.

set -euo pipefail

LABEL="${1:-snapshot}"
# Sanitise: strip whitespace, allow only [A-Za-z0-9_-]
LABEL="$(echo "$LABEL" | tr -cd '[:alnum:]_-')"
LABEL="${LABEL:-snapshot}"

TIMESTAMP="$(date +%Y-%m-%d_%H-%M-%S)"
BACKUPS_DIR="backups"

mkdir -p "$BACKUPS_DIR"

DATA_FILE="$BACKUPS_DIR/${TIMESTAMP}_${LABEL}.data.sql"
SCHEMA_FILE="$BACKUPS_DIR/${TIMESTAMP}_${LABEL}.schema.sql"

echo "=================================================================="
echo " Supabase Prod DB Backup"
echo " Label:     $LABEL"
echo " Timestamp: $TIMESTAMP"
echo " Target:    $BACKUPS_DIR/"
echo "=================================================================="
echo ""

echo "→ [1/2] Dumping DATA (public schema, data-only)..."
npx supabase db dump --linked --data-only --file "$DATA_FILE"
echo ""

echo "→ [2/2] Dumping SCHEMA (structure, RLS, triggers)..."
npx supabase db dump --linked --file "$SCHEMA_FILE"
echo ""

echo "=================================================================="
echo " Done. Files written:"
echo "=================================================================="
ls -lh "$DATA_FILE" "$SCHEMA_FILE"
echo ""
echo " Data rows sample:"
for t in cnt_books cnt_entities cnt_book_entities cnt_worlds; do
  COUNT="$(awk -v tbl="\"public\".\"$t\"" '/^INSERT INTO/ && $0 ~ tbl,/;$/' "$DATA_FILE" | grep -cE '^\s*\(' || true)"
  printf '   %-25s %s rows\n' "$t" "$COUNT"
done
echo ""
echo " Restore hint:   psql \$DATABASE_URL -f $DATA_FILE"
echo " Upload to cloud: npx tsx scripts/backup-upload.ts $DATA_FILE"
