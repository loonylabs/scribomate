/**
 * The one place E2E tests get their Supabase target and test account.
 *
 * Specs must not carry their own copy of these four constants: a target and a
 * credential copied into every spec end up in fifteen files — not by decision,
 * but by copy.
 *
 * Two things are worth knowing when reading a spec that uses this:
 *
 * - `PROJECT_REF` is derived from the Supabase hostname, not the app's.
 *   `http://127.0.0.1:54321` → `127`, so the cookie is `sb-127-auth-token`.
 * - The cookie must be scoped to `APP_HOST`, which the dev server binds as
 *   `localhost`. Naming it right but scoping it to `127.0.0.1` means the
 *   browser never sends it, and the test fails as "not logged in".
 *
 * The credentials below are seed data (`supabase/seed.sql`), not secrets: they
 * exist only in a local container that is thrown away and rebuilt.
 */

export const LOCAL_SUPABASE_URL = 'http://127.0.0.1:54321';

export const LOCAL_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';

/** Cookie name segment — from the Supabase host, see note above. */
export const LOCAL_PROJECT_REF = '127';

/** Where the app is served, and therefore the cookie's domain. */
export const APP_HOST = 'localhost';

export const APP_BASE_URL = `http://${APP_HOST}:3000`;

/** Ordinary seeded user. Admin-only flows use local-auth.fixture.ts. */
export const LOCAL_TEST_USER = {
  id: 'e2e00000-0000-4000-a000-000000000002',
  email: 'e2e-approved@scribomate.test',
  password: 'Test-Approved-2026!',
} as const;
