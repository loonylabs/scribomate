# Supabase Database Migrations

This directory contains SQL migration files for the Scribomate database schema.

## Quick Start

### Step 1: Execute the Initial Migration

1. Open your Supabase project dashboard: **https://<your-project-ref>.supabase.co**
2. Navigate to: **SQL Editor** (left sidebar)
3. Click: **New query**
4. Open `001_init_auth_and_books.sql` from this directory
5. Copy the entire file contents and paste into the SQL Editor
6. Click: **Run** (or press `Ctrl/Cmd + Enter`)
7. Wait for execution to complete (should take a few seconds)
8. Verify there are no errors in the output

### Step 2: Verify the Migration

Run these queries in the SQL Editor to confirm everything is set up correctly:

```sql
-- Check that all tables exist
SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;

-- Check that RLS is enabled on all tables
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public' 
ORDER BY tablename;

-- Verify tier configurations were seeded
SELECT * FROM tier_configs ORDER BY llm_budget_cents;

-- Check triggers are installed
SELECT trigger_name, event_manipulation, event_object_table 
FROM information_schema.triggers 
WHERE trigger_schema = 'public' 
ORDER BY event_object_table;
```

Expected results:
- **5 tables**: books, tier_configs, usage_logs, user_profiles, user_quotas
- **All tables** should have `rowsecurity = true`
- **3 tier configs**: free, pro, pro_plus
- **3+ triggers**: on_auth_user_created, on_profile_created, update_books_timestamp, etc.

### Step 3: Test User Creation Flow

1. Go to **Authentication → Users** in Supabase dashboard
2. Click **Add user** → **Create new user**
3. Enter an email and password (or use your own email for testing)
4. Click **Create user**
5. Go back to **SQL Editor** and run:

```sql
-- Check that user_profiles was auto-created
SELECT * FROM user_profiles ORDER BY created_at DESC LIMIT 1;

-- Check that user_quotas was auto-created
SELECT * FROM user_quotas ORDER BY created_at DESC LIMIT 1;
```

You should see:
- A `user_profiles` row with `tier = 'free'`
- A `user_quotas` row with `llm_budget_cents = 100` and `tts_call_limit = 50`

## Migration Files

### 001_init_auth_and_books.sql
**Status**: ✅ Ready to execute  
**Created**: 2025-01-10  
**Description**: Initial schema setup including:
- Tier configurations (Free/Pro/Pro+)
- User profiles with tier management
- Books table with JSONB for ScribomateBookData
- Quota tracking per billing period
- Usage logs for monitoring
- RLS policies for data isolation
- Auto-trigger functions for user onboarding
- Helper functions for quota management

## What Happens When a User Registers?

The migration sets up an automated flow:

```
User registers via Supabase Auth
  ↓
trigger: on_auth_user_created
  ↓
function: handle_new_user()
  → Creates user_profiles row with tier='free'
  ↓
trigger: on_profile_created
  ↓
function: handle_new_profile()
  → Creates user_quotas row for current month
    - llm_budget_cents: 100 (from tier_configs)
    - tts_call_limit: 50 (from tier_configs)
```

## Troubleshooting

### Migration fails with "relation already exists"
This means you're running the migration on a database that already has some of these tables. You can either:
- Drop the existing tables (⚠️ **deletes all data**): `DROP TABLE IF EXISTS user_profiles CASCADE;`
- Or skip to the next migration file

### RLS policies block all access
Make sure you're authenticated when testing. In the SQL Editor, RLS is bypassed by default, but when testing from your app, you need a valid JWT token.

### Triggers don't fire
Check that the trigger functions exist:
```sql
SELECT routine_name FROM information_schema.routines 
WHERE routine_schema = 'public' AND routine_type = 'FUNCTION';
```

You should see: `handle_new_user`, `handle_new_profile`, `get_current_quota`, `increment_llm_spent`, `increment_tts_calls`

## Next Steps

After successfully executing this migration:
1. ✅ Mark Phase 1A and 1B as complete in your implementation plan
2. Continue with Phase 1C: Backend Supabase Clients
3. Implement Phase 1D: Auth Middleware with JWT validation
4. Test the complete registration flow from your app

## Rollback (if needed)

If you need to completely reset the database:

```sql
-- ⚠️ WARNING: This deletes ALL data! Use only for development.
DROP TABLE IF EXISTS usage_logs CASCADE;
DROP TABLE IF EXISTS user_quotas CASCADE;
DROP TABLE IF EXISTS books CASCADE;
DROP TABLE IF EXISTS user_profiles CASCADE;
DROP TABLE IF EXISTS tier_configs CASCADE;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS handle_new_user CASCADE;
DROP FUNCTION IF EXISTS handle_new_profile CASCADE;
DROP FUNCTION IF EXISTS get_current_quota CASCADE;
DROP FUNCTION IF EXISTS increment_llm_spent CASCADE;
DROP FUNCTION IF EXISTS increment_tts_calls CASCADE;
```

Then re-run `001_init_auth_and_books.sql`.
