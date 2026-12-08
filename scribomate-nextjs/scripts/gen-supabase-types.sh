#!/usr/bin/env bash
# Generate Supabase TypeScript types without CLI stdout pollution.
# Usage: bash scripts/gen-supabase-types.sh
#
# Problem: `supabase gen types` writes diagnostic lines to stdout
# (e.g. "Connecting to db 5432", CLI update notices) which corrupt
# the generated .ts file.
# Solution: pipe through sed to strip non-TS lines.

set -euo pipefail

OUT="src/lib/supabase/database.types.ts"

npx supabase gen types typescript --local 2>/dev/null \
  | sed '/^Connecting to /d; /^A new version of Supabase CLI/d; /^We recommend updating/d' \
  > "$OUT"

echo "✓ Generated $OUT ($(wc -l < "$OUT") lines)"
