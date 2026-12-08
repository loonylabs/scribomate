# Local Development with Supabase

This guide covers setting up and running Scribomate locally with a Docker-based Supabase instance.

## Prerequisites

- Docker Desktop installed and running
- Node.js 18+ installed
- `npm install` completed in `scribomate-nextjs/`

## One command: `npm run setup`

`npm run setup` (from `scribomate-nextjs/`) does the steps below on every platform (no bash, no openssl): it
checks Node and Docker (it never starts Docker itself), runs `npm ci` only when `node_modules` is missing or
stale, runs `npx supabase start`, writes `.env.local` from `.env.example` (Supabase values with the quotes
stripped, generated secrets, `NEXT_PUBLIC_APP_URL` with the chosen port, password sign-in on) and prints the URL,
the demo user, direct links to the demo book and the audiobook page, and the hint about the consent checkbox.
Options: `--port 3300`, `--skip-install`, `--force` (replaces an existing `.env.local` after a backup), `--start`
(runs the dev server afterwards). Without `--force` an existing `.env.local` is left alone.

## Quick Start

```bash
# 1. Start local Supabase (first time takes ~3-5 min for image downloads)
npx supabase start

# 2. Switch to local environment
copy .env.local.development .env.local    # Windows
cp .env.local.development .env.local      # Mac/Linux

# 3. Start Next.js
npm run dev

# 4. Open app: http://localhost:3000  (IMPORTANT: localhost, not 127.0.0.1!)
# 5. Open Supabase Studio: http://127.0.0.1:54323
```

> **⚠️ IMPORTANT (since the i18n migration):** Always open the **Next.js app** via
> `http://localhost:3000`, **not** `127.0.0.1:3000`. The dev server binds to `--hostname localhost`;
> with `127.0.0.1`, Next.js' internal `NextResponse.rewrite` path produces a host mismatch and
> unprefixed DE marketing URLs (`/`, `/pricing`, `/blog`) run into a 308 redirect loop.
> OAuth cookies work correctly on `localhost` (the resolver maps → 127.0.0.1).
> The **Supabase service ports** (54321–54324) are still addressed via `127.0.0.1`.

## Environment Files

| File | Purpose |
|------|---------|
| `.env.local` | Active config (loaded by Next.js) |
| `.env.local.development` | Local Supabase config |
| `.env.local.production` | Cloud Supabase config (backup) |

### Switching Environments

**To Local:**
```bash
copy .env.local.development .env.local
```

**To Cloud:**
```bash
copy .env.local.production .env.local
```

### Production build against a local or self-hosted Supabase

The Content-Security-Policy (`src/lib/security/csp.ts`, used by `next.config.ts`) derives the allowed Supabase origin from `NEXT_PUBLIC_SUPABASE_URL` (the HTTP origin plus `ws://`/`wss://` for Realtime, in `connect-src`, `img-src`, `media-src`). `NEXT_PUBLIC_*` is inlined at **build** time: after changing the URL, rebuild (`npm run build`); a restart is not enough. If the URL is missing or not a valid http(s) URL, the default policy applies (`*.supabase.co` only).

## Local Services

| Service | URL | Description |
|---------|-----|-------------|
| **Next.js App** | http://localhost:3000 | Your app (localhost! not 127.0.0.1 — i18n rewrite) |
| **Supabase API** | http://127.0.0.1:54321 | REST/GraphQL endpoint |
| **Supabase Studio** | http://127.0.0.1:54323 | Database GUI |
| **Inbucket (Email)** | http://127.0.0.1:54324 | Email testing UI |
| **Database** | 127.0.0.1:54322 | PostgreSQL (user: postgres, pw: postgres) |

## Testing purchases locally (Lemon Squeezy)

**Locally, everything runs against the test store.** The `LEMONSQUEEZY_*` variables in
`.env.local` already contain the test credentials — store ID, variants and
API key are identical there to the `LEMONSQUEEZY_TEST_*` values. In the default path the code reads
the names without `TEST_`; on dev this is not a contradiction but
intentional. You can verify it on every order: Lemon Squeezy
returns `test_mode: true`.

> **The trap, and it is expensive.** A purchase without a tunnel looks as if it had
> worked: the checkout goes through, Lemon Squeezy books the order,
> the user lands on the success page. But the webhook does not reach `localhost`,
> and **without it nothing happens on our side**: the purchase record stays
> on `payment_status = 'pending'`, `ls_order_number`, `paid_total_cents` and
> `is_test_mode` stay empty, no credits are booked and no
> order confirmation is sent.
>
> Test orders without a tunnel therefore stay on `pending` permanently,
> while they show up as paid in the Lemon Squeezy dashboard. Anyone who does not
> know this believes the purchase path has been tested.

### Procedure

```bash
# 1. Dev server is running (npm run dev)
# 2. Start the tunnel
ngrok http 3000
```

Enter the HTTPS address from the ngrok output in the **Lemon Squeezy dashboard** under
*Settings → Webhooks*, with the path `/api/lemon-squeezy/webhook`:

```
https://<random>.ngrok-free.dev/api/lemon-squeezy/webhook
```

Events: at least `order_created` and `order_refunded`.

**The signing secret must match.** When creating a *new*
webhook, Lemon Squeezy generates a new secret — then
`LEMONSQUEEZY_WEBHOOK_SECRET` in `.env.local` has to be adjusted. For an
existing webhook only change the URL, then it stays the same.

Test card: `4242 4242 4242 4242`, any future expiry date, any security code.

### Check afterwards

```bash
docker exec -i supabase_db_scribomate-backend psql -U postgres -d postgres -c \
  "SELECT ls_order_number, payment_status, paid_total_cents, is_test_mode, confirmation_email_status FROM bill_credit_purchases ORDER BY created_at DESC LIMIT 3;"
```

Expected: `payment_status = 'completed'`, order number and `paid_total_cents`
filled, `is_test_mode = true`, `confirmation_email_status = 'sent'`.

If it stays on `pending`, the webhook did not arrive — check the tunnel URL in the
dashboard, and whether ngrok is still running (**the address changes on every
restart**).

### Stop the tunnel again

A running tunnel makes the local instance publicly reachable. Stop it after
the test.

## Supabase CLI Commands

```bash
# Start all services
npx supabase start

# Stop all services
npx supabase stop

# Check status and get credentials
npx supabase status

# Reset database (re-apply all migrations)
npx supabase db reset

# Create new migration
npx supabase migration new <migration_name>

# Pull schema from remote (cloud) to local
npx supabase db pull

# Push local migrations to remote (cloud)
npx supabase db push

# Generate TypeScript types from schema
npx supabase gen types typescript --local > src/lib/supabase/database.types.ts
```

## Migration Workflow

### Creating a Schema Change

1. **Make changes in Supabase Studio** (localhost:54323)
   - Create tables, columns, RLS policies, functions, etc.

2. **Generate migration file:**
   ```bash
   npx supabase db diff -f <descriptive_name>
   ```
   This creates `supabase/migrations/<timestamp>_<name>.sql`

3. **Review the generated SQL** in the migration file

4. **Test locally:**
   ```bash
   npx supabase db reset  # Re-applies all migrations
   ```

5. **Commit the migration to git**

### Pushing to Production

```bash
# Link to remote project (one-time setup)
npx supabase link --project-ref <your-project-ref>

# Push migrations to production
npx supabase db push
```

## Railway Deployment

### Environment Variables Required

Railway needs these environment variables:

```env
# Supabase (Production)
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>

# LLM Provider (Google Vertex AI)
# Vertex AI uses service account authentication - see GOOGLE_APPLICATION_CREDENTIALS
# GOOGLE_CLOUD_PROJECT=<your-project-id>

# Payments
LEMONSQUEEZY_API_KEY=<your-api-key>
LEMONSQUEEZY_STORE_ID=<your-store-id>
LEMONSQUEEZY_WEBHOOK_SECRET=<your-webhook-secret>
LEMONSQUEEZY_VARIANT_STARTER=<variant-id>
LEMONSQUEEZY_VARIANT_CREATOR=<variant-id>
LEMONSQUEEZY_VARIANT_PRO=<variant-id>
NEXT_PUBLIC_PAYMENT_PROVIDER=lemon_squeezy

# Optional
CRON_SECRET=<random-secret>
EDENAI_API_KEY=<your-api-key>
```

### Deployment Steps

1. **Connect Railway to your GitHub repo**

2. **Configure environment variables** in Railway dashboard

3. **Configure build settings:**
   - Build Command: `npm run build`
   - Start Command: `npm run start`
   - Root Directory: `scribomate-nextjs`

4. **Push to deploy:**
   ```bash
   git push origin main
   ```

### Complete Development → Production Workflow

```
┌─────────────────────────────────────────────────────────────────┐
│  LOCAL DEVELOPMENT                                               │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  1. Create feature branch                                        │
│     git checkout -b feature/new-feature                          │
│                                                                  │
│  2. Develop code + create migrations                             │
│     npx supabase migration new add_new_table                     │
│     → Creates: supabase/migrations/20260110_add_new_table.sql    │
│                                                                  │
│  3. Test locally (Docker Supabase)                               │
│     npx supabase db reset    # Applies all migrations            │
│     npm run dev                                                  │
│     → Open app: http://localhost:3000                            │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  DEPLOYMENT (ALWAYS: DB first, then app!)                        │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  4. Optional: check the diff                                     │
│     npx supabase db diff                                         │
│                                                                  │
│  5. Push migrations to cloud Supabase                            │
│     npx supabase db push                                         │
│                                                                  │
│  6. Commit & push code                                           │
│     git add .                                                    │
│     git commit -m "feat: new feature"                            │
│     git push origin feature/new-feature                          │
│                                                                  │
│  7. Create PR & merge into master                                │
│     → Railway deploys automatically                              │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

**⚠️ Order matters:** Always `db push` first, then `git push`!
If new code needs a new table, it must exist before the code is deployed.

**Quick Reference:**
```bash
# Create a new migration
npx supabase migration new my_feature

# Test locally
npx supabase db reset && npm run dev

# Deploy
npx supabase db push                    # 1. DB first!
git add . && git commit -m "feat: ..."
git push                                # 2. Code afterwards
```

## Troubleshooting

### Docker not running
```
Error: Docker Desktop is a prerequisite...
```
Start Docker Desktop and wait for green status.

### Port already in use
```bash
npx supabase stop  # Stop all services
npx supabase start # Restart
```

### Migration error "cannot insert multiple commands"
Your migration file is too large. Split it into smaller files or use `db pull` from remote.

### Database connection refused
Make sure Supabase is running: `npx supabase status`

### Auth not working locally
Check that `.env.local` has the correct local keys:
```env
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### OAuth login doesn't persist session
**Symptom:** Google login works, but you're not logged in after redirect.

**Cause:** Host mismatch between the browser URL and the cookie domain.

**Solution:**
1. Always access the Next.js app via `http://localhost:3000` (not `127.0.0.1` — since the i18n migration, see Quick Start)
2. Ensure `NEXT_PUBLIC_APP_URL=http://localhost:3000` in `.env.local`
3. Clear browser cookies and try again in incognito mode

## Testing

```bash
# Unit & API tests (uses mocks)
npm test

# E2E tests (requires running services)
npx playwright test

# Integration tests with live LLM (costs credits!)
INTEGRATION_TEST_LLM=true npx vitest run tests/integration
```

## Useful Links

- [Supabase CLI Docs](https://supabase.com/docs/guides/cli)
- [Railway Docs](https://docs.railway.app)
