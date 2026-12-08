# scribomate-nextjs

The Scribomate application: Next.js 16 (App Router), React 19, TypeScript, Supabase, Vertex AI.
For what the product did, its status (discontinued December 2026) and the architecture overview, see the
[root README](../README.md). This file is for developers working in the code.

All commands below run **in this directory** (`scribomate-nextjs/`).

## Requirements

- Node.js 22 (pinned in `.node-version`)
- Docker, for local Supabase (`npx supabase start`)
- For AI features: a billed Google Cloud project with Vertex AI and a service account
- For sign-in through the UI: a Google OAuth client (the login page is Google-only)

Setup step by step, including what works without which credential:
[root README, "Running it locally"](../README.md#running-it-locally). Every environment variable is
documented in [`.env.example`](.env.example).

## Project layout

| Path | Contents |
|---|---|
| `src/app/(app)/` | Signed-in app pages: dashboard, Whiteboard, book/section creators, Mira Cards, `/listen`, settings, admin |
| `src/app/(marketing)/[locale]/` | Public pages (landing, pricing, blog, FAQ, legal); German without prefix, English under `/en/` |
| `src/app/api/` | Route handlers; AI actions are `/initiate` routes that create a job and return its ID |
| `src/proxy.ts` | Next 16 proxy (formerly middleware): session, locale routing, public-route allowlist, pending-account gate |
| `src/components/` | UI, grouped by feature (`BookCreator`, `SectionCreator`, `whiteboard`, `MiraCards`, `adventure`, `listen`, `shared/ExportStudio`, ...) |
| `src/lib/` | Server and client logic: `services/` (jobs, exports, TTS, adventure engine, storage), `api/` (schemas, route factories, `apiFetch`), `quota/` (credit estimators), `storage/` (Google Drive adapter), `contexts/`, `hooks/` |
| `src/usecases/ai-usecases/` | One class per AI task, grouped by domain (book-creator, book-section-creator, whiteboard, adventure, voice, ...) |
| `src/shared/` | Code shared by client and server: model/use-case config, types |
| `src/remotion/` | Video compositions for the story-video export |
| `src/sw.ts` | Service worker (Serwist): offline reading and listening |
| `supabase/migrations/` | Schema history as plain SQL (`_archive*` and `_rollback` folders are not applied) |
| `supabase/seed.sql` | Seed data incl. password-based test users for the security/E2E suites |
| `tests/` | `unit/`, `api/`, `hooks/`, `integration/` (DB + live LLM), `security/`, `e2e/` (Playwright), `shared/` |
| `eval/` | LLM evaluation harness: generate, judge with an LLM, report a leaderboard |
| `scripts/` | Build wrapper, test summary runner, audits, type generation |
| `public/locales/{de,en}/` | i18n namespaces |

## npm scripts that matter

| Script | What it does |
|---|---|
| `npm run dev` | Dev server on `http://localhost:3000` (open `localhost`, not `127.0.0.1`) |
| `npm run dev:clean` | Same, after removing a stale `.next/dev/lock` |
| `npm run build` | Production build via `scripts/build-prod.js`: Webpack (needed by Serwist), Node heap raised to 8 GB |
| `npm start` | Start the built app; first writes GCP credentials from an env var (hosted deployments; POSIX shell only) |
| `npm run lint` | ESLint with project rules (no bare `fetch('/api/...')`, no schema imports from the `@/lib/api` barrel, no raw `<img>` for user media, design-token warnings). The full rule set reports existing debt (mostly `no-explicit-any`); CI runs `npx eslint --config eslint.ci.config.mjs`, which reports those 18 rules as warnings and fails on everything else |
| `npm run test:changed` | **Default loop**: Vitest on tests affected by uncommitted changes, compact summary |
| `npm run test:quick` | Same, stopping at the first failure |
| `npm run test:unit` | All unit tests |
| `npm run test:api` | All route-handler tests (Supabase and models mocked) |
| `npm test` | Full Vitest suite (unit, API, hooks, DB integration, build inspection) |
| `npm run test:security:api` | Security suite against local Supabase (RLS, client privileges, admin/auth sweeps) |
| `npm run test:e2e` | Playwright E2E (starts `npm run dev` if no server is running) |
| `npm run test:e2e:local` | Playwright security E2E with the seeded password users |
| `npm run audit:auth:strict` | Fails on any service-role database read in an API route without an ownership check |
| `npm run db:gen-types` | Regenerate `src/lib/supabase/database.types.ts` from the local database |

The `test:adventure:*` and `test:mira:*` scripts and `npm run test:integration` call real models and cost
money; they expect a service-account key file (`./vertex-ai-service-account.json`) and read
`GOOGLE_CLOUD_PROJECT` from the shell environment or from `.env.local` (loaded by `tests/setup.ts`). Set it
to your own Google Cloud project before running them.

## Test strategy

- **Fast loop first.** `test:changed` runs only what the working-tree changes touch. Unit and API tests
  need no services.
- **Database tests are real.** `tests/integration/db/` and `tests/security/` run against local Supabase
  and skip or fail clearly when it is not reachable. Security tests assert each attack twice: the request
  fails **and** the data, read back over a different path, is unchanged.
- **Guards for invariants that are easy to break silently.** Static: every new `SECURITY DEFINER`
  function must revoke public access or be on the allowlist (`tests/shared/clientPrivileges.ts`); every
  self-authenticating route must be reachable past the proxy. Against the local database: every active
  model is admin-only or pinned to an EU region.
- **Live-LLM tests are opt-in** (`INTEGRATION_TEST_LLM=true`) because they call billed models; the eval
  harness in `eval/` measures output quality and cost per model.
- **E2E** runs in six Playwright projects (desktop Chromium/Firefox/WebKit, mobile Chrome/Safari, tablet).
  Authenticated specs sign in the seeded users and set the Supabase session cookie directly
  (`tests/e2e/fixtures/auth.fixture.ts`).

## Conventions worth knowing

- **Zod schema first.** `z.object()` strips unknown keys, so a new field that flows through an API route
  must be added to the route's schema, or it is silently lost on save.
- **Import schemas from their file**, never from the `@/lib/api` barrel: the barrel is imported widely,
  and a schema change there would invalidate a large part of the test cache.
- **Use cases name a tier, not a model.** A use case sets `readonly useCase`, its execution limits live in
  one central config, and the model comes from the `cfg_models` table by tier.
- **Model rows are deactivated, never deleted**, so historical usage records keep their joins.
- **Internal API calls use `apiFetch`**, which carries the version headers that force an outdated PWA to
  reload.
- **Semantic design tokens** (`bg-panel`, `text-text-primary`, `border-border`, ...) instead of hardcoded
  light/dark colour pairs.

## Documentation

Developer docs live in [`docs/`](docs/). The project was German-first; the docs were translated into
English for this release.

| Document | Topic | Language |
|---|---|---|
| [architecture/llm-jobs.md](docs/architecture/llm-jobs.md) | Job tables, orchestrators, `/initiate` routes, resume after reload | English |
| [architecture/credit-reservation-flow.md](docs/architecture/credit-reservation-flow.md) | Reserve / commit / refund, worst-case estimates, top-up safety net | English |
| [TESTING.md](docs/TESTING.md) | Test layers, commands, live-LLM suite | English |
| [STORAGE-ARCHITECTURE.md](docs/STORAGE-ARCHITECTURE.md) | Google Drive adapter, media references, internal proxy | English |
| [TTS-ARCHITECTURE.md](docs/TTS-ARCHITECTURE.md) | Voice casting, dialogue TTS, style prompts, regions | English |
| [PWA.md](docs/PWA.md) | Offline reading and listening, service-worker caching | English |
| [WIZARD-ARCHITECTURE.md](docs/WIZARD-ARCHITECTURE.md) | Two-column wizard layout and step configuration | English |
| [CHARACTER-DATA-MODEL.md](docs/CHARACTER-DATA-MODEL.md) | World-global characters with per-book and per-variant overrides | English |

The eval harness has its own notes in [`eval/README.md`](eval/README.md).

## License

MIT, see [LICENSE](../LICENSE).
