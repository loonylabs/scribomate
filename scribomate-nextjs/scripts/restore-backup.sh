#!/usr/bin/env bash
#
# Restore a Scribomate backup into local Supabase Docker instance.
#
# Usage:
#   ./scripts/restore-backup.sh --latest
#   ./scripts/restore-backup.sh --file backup_2026-03-06_12-00.dump.gpg
#   ./scripts/restore-backup.sh --list
#   ./scripts/restore-backup.sh --help
#
# Environment:
#   BACKUP_ENCRYPTION_KEY  - GPG passphrase (or will prompt interactively)
#   SUPABASE_SERVICE_ROLE_KEY - For downloading from Supabase Storage (from .env.local)
#   NEXT_PUBLIC_SUPABASE_URL  - Supabase project URL (from .env.local)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
DOCKER_CONTAINER="supabase_db_scribomate-backend"
TEMP_DIR=""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

cleanup() {
  if [[ -n "$TEMP_DIR" && -d "$TEMP_DIR" ]]; then
    rm -rf "$TEMP_DIR"
  fi
}

trap cleanup EXIT

log() { echo -e "${BLUE}[restore]${NC} $1"; }
success() { echo -e "${GREEN}[restore]${NC} $1"; }
warn() { echo -e "${YELLOW}[restore]${NC} $1"; }
error() { echo -e "${RED}[restore]${NC} $1" >&2; }

show_help() {
  cat <<'HELP'
Scribomate Backup Restore Tool

Usage:
  restore-backup.sh --latest              Download & restore the most recent backup
  restore-backup.sh --file <name.gpg>     Download & restore a specific backup
  restore-backup.sh --list                List available backups
  restore-backup.sh --help                Show this help

Environment Variables:
  BACKUP_ENCRYPTION_KEY    GPG passphrase for decryption (will prompt if not set)

Prerequisites:
  - Local Supabase running (npx supabase start)
  - Docker running
  - gpg installed
  - .env.local with NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY

Notes:
  - Only the 'public' schema is restored (auth, storage, etc. are untouched)
  - Local auth users and storage configuration remain intact
  - If local schema has diverged, run 'npx supabase db reset' first
HELP
}

check_prerequisites() {
  # Check Docker
  if ! docker info &>/dev/null; then
    error "Docker is not running. Start Docker first."
    exit 1
  fi

  # Check container
  if ! docker ps --format '{{.Names}}' | grep -q "^${DOCKER_CONTAINER}$"; then
    error "Container '${DOCKER_CONTAINER}' is not running."
    error "Start local Supabase with: npx supabase start"
    exit 1
  fi

  # Check gpg
  if ! command -v gpg &>/dev/null; then
    error "gpg is not installed. Install GnuPG first."
    exit 1
  fi

  # Check tsx (needed for backup-helper)
  if ! npx tsx --version &>/dev/null 2>&1; then
    error "tsx is not available. Run 'npm install' first."
    exit 1
  fi
}

get_passphrase() {
  if [[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]]; then
    echo "$BACKUP_ENCRYPTION_KEY"
    return
  fi

  # Prompt interactively
  read -s -p "Enter GPG passphrase: " passphrase
  echo "" >&2
  if [[ -z "$passphrase" ]]; then
    error "Passphrase cannot be empty."
    exit 1
  fi
  echo "$passphrase"
}

do_list() {
  cd "$PROJECT_DIR"
  npx tsx scripts/backup-helper.ts list
}

do_restore() {
  local mode="$1"   # "latest" or "file"
  local file_arg="${2:-}"

  check_prerequisites

  TEMP_DIR=$(mktemp -d)
  local encrypted_file="$TEMP_DIR/backup.dump.gpg"
  local decrypted_file="$TEMP_DIR/backup.dump"

  # Step 1: Download
  log "Downloading backup from Supabase Storage..."
  cd "$PROJECT_DIR"

  if [[ "$mode" == "latest" ]]; then
    npx tsx scripts/backup-helper.ts download-latest > "$encrypted_file"
  else
    log "File: $file_arg"
    npx tsx scripts/backup-helper.ts download "$file_arg" > "$encrypted_file"
  fi

  local file_size
  file_size=$(wc -c < "$encrypted_file" | tr -d ' ')
  if [[ "$file_size" -eq 0 ]]; then
    error "Downloaded file is empty. Check your Supabase credentials and bucket."
    exit 1
  fi

  success "Downloaded $(numfmt --to=iec "$file_size" 2>/dev/null || echo "${file_size} bytes")"

  # Step 2: Decrypt
  log "Decrypting backup..."
  local passphrase
  passphrase=$(get_passphrase)

  echo "$passphrase" | gpg --batch --yes --decrypt \
    --passphrase-fd 0 \
    --output "$decrypted_file" \
    "$encrypted_file" 2>/dev/null

  # Remove encrypted file immediately
  rm -f "$encrypted_file"

  success "Decryption successful."

  # Step 3: Confirm
  echo ""
  warn "WARNING: This will overwrite PUBLIC schema data in your local Supabase database."
  warn "Auth users, storage config, and other schemas will NOT be affected."
  echo ""
  read -p "Continue with restore? [y/N] " -n 1 -r
  echo ""

  if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    log "Restore cancelled."
    exit 0
  fi

  # Step 4: Restore via Docker
  log "Restoring into local Supabase (public schema only)..."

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
    < "$decrypted_file" 2>&1 | while IFS= read -r line; do
      # pg_restore emits warnings for objects that don't exist — filter noise
      if [[ "$line" != *"does not exist, skipping"* ]]; then
        echo "  $line"
      fi
    done || true  # pg_restore returns non-zero for warnings, which is OK

  success "Restore complete!"
  echo ""
  log "Verify in Supabase Studio: http://127.0.0.1:54323"
  log "Quick check:"
  echo "  docker exec -i $DOCKER_CONTAINER psql -U postgres -d postgres -c \\"
  echo "    \"SELECT schemaname, COUNT(*) as tables FROM pg_tables WHERE schemaname = 'public' GROUP BY schemaname;\""
}

# --- Main ---

case "${1:-}" in
  --help|-h)
    show_help
    ;;
  --list|-l)
    do_list
    ;;
  --latest)
    do_restore "latest"
    ;;
  --file|-f)
    if [[ -z "${2:-}" ]]; then
      error "Usage: restore-backup.sh --file <backup_name.dump.gpg>"
      exit 1
    fi
    do_restore "file" "$2"
    ;;
  *)
    error "Unknown option: ${1:-}"
    echo ""
    show_help
    exit 1
    ;;
esac
