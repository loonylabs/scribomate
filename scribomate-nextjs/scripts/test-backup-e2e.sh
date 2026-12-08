#!/usr/bin/env bash
#
# End-to-End Backup Test (local, direct — no API server needed)
#
# Runs the same steps as the API route but directly on the command line:
#   1. pg_dump from cloud Supabase DB
#   2. GPG encrypt
#   3. Upload to Supabase Storage bucket
#   4. (Optional) Restore into local Docker Supabase
#
# Prerequisites:
#   - .env.local with cloud Supabase credentials (npm run env:cloud)
#   - Local Supabase running for restore: npx supabase start
#
# Usage:
#   npm run backup:test
#   bash scripts/test-backup-e2e.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
DOCKER_CONTAINER="supabase_db_scribomate-backend"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log() { echo -e "${BLUE}[test]${NC} $1"; }
success() { echo -e "${GREEN}[test]${NC} $1"; }
warn() { echo -e "${YELLOW}[test]${NC} $1"; }
error() { echo -e "${RED}[test]${NC} $1" >&2; }

# Load env vars from .env.local
load_env() {
  local env_file="$PROJECT_DIR/.env.local"
  if [[ ! -f "$env_file" ]]; then
    error ".env.local not found. Run: npm run env:cloud"
    exit 1
  fi
  # Export vars we need (skip comments and empty lines)
  while IFS='=' read -r key value; do
    [[ -z "$key" || "$key" == \#* ]] && continue
    export "$key"="$value" 2>/dev/null || true
  done < "$env_file"
}

# Find pg_dump binary
find_pg_dump() {
  local candidates=("pg_dump" "C:\\Program Files\\PostgreSQL\\17\\bin\\pg_dump.exe" "C:\\Program Files\\PostgreSQL\\16\\bin\\pg_dump.exe")
  for c in "${candidates[@]}"; do
    if "$c" --version &>/dev/null; then
      echo "$c"
      return
    fi
  done
  error "pg_dump not found. Install: winget install PostgreSQL.PostgreSQL.17"
  exit 1
}

# Find gpg binary
find_gpg() {
  local candidates=("gpg" "C:\\Program Files\\Git\\usr\\bin\\gpg.exe" "C:\\Program Files\\GnuPG\\bin\\gpg.exe")
  for c in "${candidates[@]}"; do
    if "$c" --version &>/dev/null; then
      echo "$c"
      return
    fi
  done
  error "gpg not found. Install GnuPG or Git for Windows."
  exit 1
}

cleanup() {
  # Clean up unencrypted dump if it exists
  [[ -n "${DUMP_FILE:-}" && -f "$DUMP_FILE" ]] && rm -f "$DUMP_FILE"
  [[ -n "${RESTORE_FILE:-}" && -f "$RESTORE_FILE" ]] && rm -f "$RESTORE_FILE"
}
trap cleanup EXIT

# ─── Setup ───

load_env

BACKUP_PATH="${BACKUP_VOLUME_PATH:-./backups}"
if [[ "$BACKUP_PATH" == "./"* ]]; then
  BACKUP_PATH="$PROJECT_DIR/${BACKUP_PATH#./}"
fi
mkdir -p "$BACKUP_PATH"

TIMESTAMP=$(date +%Y-%m-%d_%H-%M)
DUMP_FILE="$BACKUP_PATH/backup_${TIMESTAMP}.dump"
GPG_FILE="$BACKUP_PATH/backup_${TIMESTAMP}.dump.gpg"

echo ""
log "═══════════════════════════════════════════"
log "  Scribomate Backup E2E Test"
log "═══════════════════════════════════════════"
echo ""

# ─── Step 0: Preflight ───

log "Step 0: Checking prerequisites..."

PG_DUMP=$(find_pg_dump)
success "  pg_dump: $PG_DUMP"

GPG=$(find_gpg)
success "  gpg:     $GPG"

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  error "SUPABASE_DB_URL not set in .env.local"
  exit 1
fi
success "  SUPABASE_DB_URL: set"

if [[ -z "${BACKUP_ENCRYPTION_KEY:-}" ]]; then
  error "BACKUP_ENCRYPTION_KEY not set in .env.local"
  exit 1
fi
success "  BACKUP_ENCRYPTION_KEY: set"

if [[ -z "${NEXT_PUBLIC_SUPABASE_URL:-}" || -z "${SUPABASE_SERVICE_ROLE_KEY:-}" ]]; then
  warn "  Supabase credentials missing — Storage upload will be skipped"
  SKIP_STORAGE=true
else
  success "  Supabase Storage credentials: set"
  SKIP_STORAGE=false
fi

echo ""

# ─── Step 1: pg_dump ───

log "Step 1: Running pg_dump against cloud database..."
log "  Output: $DUMP_FILE"

START_TIME=$SECONDS
"$PG_DUMP" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file "$DUMP_FILE" \
  "$SUPABASE_DB_URL"
DUMP_DURATION=$((SECONDS - START_TIME))

DUMP_SIZE=$(wc -c < "$DUMP_FILE" | tr -d ' ')
DUMP_SIZE_HUMAN=$(numfmt --to=iec "$DUMP_SIZE" 2>/dev/null || echo "${DUMP_SIZE} bytes")

success "  Done in ${DUMP_DURATION}s — $DUMP_SIZE_HUMAN"
echo ""

# ─── Step 2: GPG Encrypt ───

log "Step 2: Encrypting with GPG (AES256)..."

echo "$BACKUP_ENCRYPTION_KEY" | "$GPG" \
  --batch --yes \
  --symmetric \
  --cipher-algo AES256 \
  --passphrase-fd 0 \
  --output "$GPG_FILE" \
  "$DUMP_FILE" 2>/dev/null

# Remove unencrypted dump
rm -f "$DUMP_FILE"
DUMP_FILE="" # prevent cleanup trap from trying again

GPG_SIZE=$(wc -c < "$GPG_FILE" | tr -d ' ')
GPG_SIZE_HUMAN=$(numfmt --to=iec "$GPG_SIZE" 2>/dev/null || echo "${GPG_SIZE} bytes")

success "  Encrypted: $GPG_SIZE_HUMAN → $(basename "$GPG_FILE")"
echo ""

# ─── Step 3: Upload to Supabase Storage ───

if [[ "$SKIP_STORAGE" == "true" ]]; then
  warn "Step 3: Skipping Supabase Storage upload (no credentials)"
else
  log "Step 3: Uploading to Supabase Storage (system-backups bucket)..."

  cd "$PROJECT_DIR"
  if npx tsx scripts/backup-upload.ts "$GPG_FILE" 2>&1; then
    success "  Uploaded to Supabase Storage!"
  else
    warn "  Upload failed (backup still saved locally)"
  fi
fi

echo ""

# ─── Step 4: List results ───

log "Step 4: Summary"
echo ""
success "  Local backup: $GPG_FILE"
ls -lh "$GPG_FILE"
echo ""

if [[ "$SKIP_STORAGE" != "true" ]]; then
  log "  Checking Supabase Storage..."
  cd "$PROJECT_DIR"
  npx tsx scripts/backup-helper.ts list 2>&1 || warn "  Could not list (may need a moment to propagate)"
  echo ""
fi

# ─── Step 5: Restore (optional) ───

if ! docker ps --format '{{.Names}}' | grep -q "$DOCKER_CONTAINER"; then
  warn "Step 5: Skipping restore — local Supabase not running."
  warn "  Start with: npx supabase start"
  echo ""
  success "Backup test complete (without restore)."
  exit 0
fi

echo ""
log "Step 5: Restore into local Supabase?"
warn "  This will overwrite PUBLIC schema data in your local database."
warn "  Auth users and storage config will NOT be affected."
read -p "  Continue? [y/N] " -n 1 -r
echo ""

if [[ ! $REPLY =~ ^[Yy]$ ]]; then
  log "Skipping restore."
  echo ""
  success "Backup test complete (without restore)."
  exit 0
fi

# Decrypt
log "  Decrypting..."
RESTORE_FILE="/tmp/scribomate_restore_$$.dump"

echo "$BACKUP_ENCRYPTION_KEY" | "$GPG" \
  --batch --yes --decrypt \
  --passphrase-fd 0 \
  --output "$RESTORE_FILE" \
  "$GPG_FILE" 2>/dev/null

success "  Decrypted."

# Count tables before
BEFORE=$(docker exec -i "$DOCKER_CONTAINER" \
  psql -U postgres -d postgres -t -c \
  "SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'public';" | tr -d ' ')

# Restore
log "  Running pg_restore (public schema only)..."

docker exec -i "$DOCKER_CONTAINER" \
  pg_restore \
    --clean \
    --if-exists \
    --no-owner \
    --no-privileges \
    --schema=public \
    --dbname=postgres \
    --role=postgres \
    --username=postgres \
  < "$RESTORE_FILE" 2>&1 | while IFS= read -r line; do
    # Filter expected warnings (trigger deps, FK to auth.users, already exists)
    if [[ "$line" == *"does not exist, skipping"* ]] || \
       [[ "$line" == *"already exists"* ]] || \
       [[ "$line" == *"is not present in table \"users\""* ]] || \
       [[ "$line" == *"other objects depend on it"* ]] || \
       [[ "$line" == *"on_auth_user_created"* ]] || \
       [[ "$line" == *"errors ignored on restore"* ]]; then
      continue
    fi
    # Show unexpected errors
    if [[ -n "$line" ]]; then
      echo "    $line"
    fi
  done || true

rm -f "$RESTORE_FILE"
RESTORE_FILE=""

# Verify
AFTER=$(docker exec -i "$DOCKER_CONTAINER" \
  psql -U postgres -d postgres -t -c \
  "SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'public';" | tr -d ' ')

BOOKS=$(docker exec -i "$DOCKER_CONTAINER" \
  psql -U postgres -d postgres -t -c \
  "SELECT COUNT(*) FROM cnt_books;" 2>/dev/null | tr -d ' ')

USERS=$(docker exec -i "$DOCKER_CONTAINER" \
  psql -U postgres -d postgres -t -c \
  "SELECT COUNT(*) FROM user_profiles;" 2>/dev/null | tr -d ' ')

echo ""
success "  Restore complete!"
success "  Tables: $AFTER (was $BEFORE)"
success "  Books: ${BOOKS:-?} | Users: ${USERS:-?}"
log "  Verify in Supabase Studio: http://127.0.0.1:54323"
echo ""
success "═══ All done! ═══"
