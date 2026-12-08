# Architecture

How Scribomate is put together: the components, how a request and an AI job flow through them, where
data lives, and which invariants the tests hold in place. The [root README](../README.md) has the
product tour and a one-page diagram; this document goes one level deeper. Every path named here exists
in this repository.

Scribomate was discontinued in December 2026. This document describes the final state of the code.

## Contents

1. [System overview](#1-system-overview)
2. [Code layout](#2-code-layout)
3. [Request path](#3-request-path)
4. [The AI job system](#4-the-ai-job-system)
5. [AI provider layer](#5-ai-provider-layer)
6. [User files in the user's Google Drive](#6-user-files-in-the-users-google-drive)
7. [Offline PWA](#7-offline-pwa)
8. [Internationalisation and routing](#8-internationalisation-and-routing)
9. [Wizards, characters and the UI system](#9-wizards-characters-and-the-ui-system)
10. [Data model](#10-data-model)
11. [Security model](#11-security-model)
12. [EU data residency](#12-eu-data-residency)
13. [Testing strategy](#13-testing-strategy)
14. [Known gaps in the final state](#14-known-gaps-in-the-final-state)
15. [Further reading](#15-further-reading)

---

## 1. System overview

One Next.js 16 application (App Router, Node.js runtime) serves the marketing pages, the signed-in app
and the API. Supabase provides Postgres, Auth, Realtime and a small amount of storage for app-owned
assets. Language, image and speech models are called through the author's own provider-agnostic npm
packages. Files a user generates are written to that user's own Google Drive.

```mermaid
flowchart TB
  subgraph Browser["Browser / installed PWA"]
    Pages["App Router pages<br/>React 19 + contexts"]
    Hooks["Job hooks<br/>useJob, usePipelineJob, postViaJobPipeline"]
    Media["GDriveImage / GDriveAudio / GDriveVideo<br/>blob cache"]
    SW["Service worker (Serwist)<br/>Cache API + IndexedDB"]
  end

  subgraph Next["Next.js server"]
    Proxy["src/proxy.ts<br/>session, locale rewrite, public-route allowlist"]
    Routes["Route handlers<br/>Zod validation, route factories"]
    Orch["Job orchestrators<br/>LLM, pipeline, export"]
    UC["AI use cases<br/>one class per task, tier not model"]
    Workers["Export workers<br/>Puppeteer, ffmpeg, Remotion"]
    IProxy["/api/storage/internal-proxy<br/>server-only, secret-locked"]
  end

  subgraph Supa["Supabase"]
    PG[("Postgres<br/>RLS, reservation RPCs, pg_cron")]
    RT["Realtime<br/>job rows"]
    Auth["Auth<br/>Google OAuth"]
    Bucket["Storage<br/>app-owned assets only"]
  end

  subgraph Models["Model providers (EU regions)"]
    Vertex["Vertex AI<br/>Gemini text, image, speech"]
    Other["Bedrock, ElevenLabs, ...<br/>parked or admin-only"]
  end

  Drive["User's Google Drive<br/>scope drive.file"]

  Pages -->|"apiFetch"| Proxy --> Routes --> Orch
  Orch -->|"reserve / commit / refund"| PG
  Orch --> UC -->|"@loonylabs/*-middleware"| Vertex
  UC -.-> Other
  Orch --> Workers -->|"upload"| Drive
  Workers -->|"read assets"| IProxy --> Drive
  PG --> RT -->|"status updates"| Hooks
  Media -->|"direct, user's OAuth token"| Drive
  Pages --> Auth
  SW -.->|"offline"| Pages
```

Three ideas shape most of the code:

- **Every AI action is a database row.** The browser never waits on a model call over an open HTTP
  request; it gets a job ID and follows the row over Realtime ([section 4](#4-the-ai-job-system)).
- **Money moves only inside Postgres functions.** Credits are reserved, committed and refunded by RPCs
  in one transaction each; application code asks, the database decides.
- **User files never pass through the app server on the way to the user.** The browser reads them from
  Google Drive directly ([section 6](#6-user-files-in-the-users-google-drive)).

## 2. Code layout

All application code lives in [`scribomate-nextjs/`](../scribomate-nextjs/). The developer README has
the full table ([`scribomate-nextjs/README.md`](../scribomate-nextjs/README.md)); the parts that matter
for this document:

| Path | What lives there |
|---|---|
| `src/app/(app)/`, `src/app/(marketing)/[locale]/` | Signed-in pages; public pages with locale routing |
| `src/app/api/` | 275 route handlers, among them more than 80 `/initiate` routes that create jobs |
| `src/proxy.ts` | Next 16 proxy (formerly middleware) |
| `src/lib/services/jobs/` | Job orchestrators, credit reservation, idempotency, ownership gate |
| `src/usecases/ai-usecases/` | AI use-case classes, grouped by domain |
| `src/shared/config/` | Use-case registry, execution limits, model resolution |
| `src/lib/storage/` | Google Drive adapter, cache policies, offline persistence |
| `src/lib/services/adventure/` | Adventure Mode game engine (pure functions) |
| `supabase/migrations/` | 211 SQL migrations, applied in file-name order |
| `tests/` | Unit, API, hooks, integration, security, E2E |
| `eval/` | LLM evaluation harness |

## 3. Request path

1. **`apiFetch`** ([`src/lib/api/apiFetch.ts`](../scribomate-nextjs/src/lib/api/apiFetch.ts)) is the
   only way the browser calls `/api/*`; an ESLint rule forbids a bare `fetch('/api/...')`. Every API
   response carries `X-App-Version` and `X-Min-Client-Version`. If an installed PWA is older than the
   minimum, `apiFetch` raises a blocking force-update dialog instead of letting old client code talk to a
   changed API ([`src/lib/config/version.config.ts`](../scribomate-nextjs/src/lib/config/version.config.ts)).
2. **`src/proxy.ts`** refreshes the Supabase session, rewrites locale paths for the marketing pages and
   rejects unauthenticated API calls, except for an explicit `PUBLIC_ROUTES` list. Routes that
   authenticate themselves (cron jobs with a bearer secret, webhooks with a signature, the internal media
   proxy) must be on that list, or the proxy answers 401 before the route runs. That failure mode
   happened twice, so a unit test now asserts that every such route is reachable
   ([`tests/unit/proxy/cronRoutesReachable.test.ts`](../scribomate-nextjs/tests/unit/proxy/cronRoutesReachable.test.ts),
   [`isPublicRoute.test.ts`](../scribomate-nextjs/tests/unit/proxy/isPublicRoute.test.ts)).
3. **Route handlers** validate the body with Zod. Because `z.object()` silently strips unknown keys, a
   new field that is missing from the route schema is lost on save without an error; the convention is to
   update the schema first. Schemas are imported from their own file, never from the `@/lib/api` barrel
   (lint-enforced), because the barrel is imported so widely that a schema change there would invalidate
   most of the test cache.
4. **Route factories** remove boilerplate: `createLLMJobRoute`
   ([`src/lib/api/llm-job-route.factory.ts`](../scribomate-nextjs/src/lib/api/llm-job-route.factory.ts))
   wires authentication, schema validation, the ownership gate, idempotency, credit reservation and
   Realtime status for an AI endpoint in about thirty lines.
5. **Reads of the user's own data** in the browser go straight to Postgres under row-level security;
   anything involving money, other users or server state goes through a route.

## 4. The AI job system

Full reference: [`docs/architecture/llm-jobs.md`](../scribomate-nextjs/docs/architecture/llm-jobs.md)
and [`docs/architecture/credit-reservation-flow.md`](../scribomate-nextjs/docs/architecture/credit-reservation-flow.md).

### Three job tables

| Table | Holds | Orchestrator |
|---|---|---|
| `sys_jobs_llm` | One model call. Stand-alone, or a child of a pipeline (`pipeline_id`). | [`LLMJobOrchestrator`](../scribomate-nextjs/src/lib/services/jobs/LLMJobOrchestrator.ts) |
| `sys_jobs_pipeline` | A multi-step run whose steps are `sys_jobs_llm` children | [`PipelineJobOrchestrator`](../scribomate-nextjs/src/lib/services/jobs/PipelineJobOrchestrator.ts), configured per pipeline in [`orchestrators/`](../scribomate-nextjs/src/lib/services/jobs/orchestrators/) |
| `sys_jobs_export` | File generation: PDF, EPUB, audio, images, video | [`ExportJobOrchestrator`](../scribomate-nextjs/src/lib/services/exports/ExportJobOrchestrator.ts) |

All three share the state machine `pending → running → completed | failed` and are published to
Supabase Realtime. Five pipelines exist: the Whiteboard auto-pilot (also used by the Mira Cards story
modes through a `mira` profile), Adventure prep, Adventure build, Illustrated Book Lite and character
extraction.

### Lifecycle of a job

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant R as /initiate route
  participant DB as Postgres
  participant W as Worker (same process, not awaited)
  participant M as Model
  B->>R: POST /api/.../initiate
  R->>R: auth, Zod, ownership gate, preValidate
  R->>DB: active identical job in the last 60 s?
  alt duplicate
    DB-->>R: existing job id
  else new
    R->>DB: create_llm_job_with_reservation (row + credit hold, one transaction)
    DB-->>R: job id, or not enough credits
  end
  R-->>B: 200 { jobId } or 402 INSUFFICIENT_CREDITS
  B->>DB: subscribe to the job row (Realtime)
  R-)W: run lifecycle
  W->>DB: status = running
  W->>M: use case via middleware
  W->>DB: domain write (book, section, ...)
  W->>DB: commit_credits (actual cost, capped at the hold)
  W->>DB: status = completed, result
  DB--)B: Realtime update
  Note over W,DB: Any failure before commit: refund_credits, status = failed.<br/>pg_cron fails and refunds jobs stuck in "running" for more than 10 minutes.
```

The worker is a plain promise in the same Node.js process that is not awaited by the route. That needs
a long-running server, not a serverless function that is frozen after the response; the app ran as a
long-running container. A container restart kills running workers, which is what the stuck-job
cron below is for.

The worker sequence lives in one helper, `runLLMJobLifecycleOnExistingJob`
([`jobHelpers.ts`](../scribomate-nextjs/src/lib/services/jobs/jobHelpers.ts)). Its order is deliberate:
the domain write happens **before** credits are committed, so a failed write refunds the whole hold and
the user is never charged for a result they did not get. If the process dies after the domain write but
before the status update, the stuck-job cron
([`20260429100500_lj01_stuck_job_cron.sql`](../scribomate-nextjs/supabase/migrations/20260429100500_lj01_stuck_job_cron.sql))
marks the job failed and releases the hold; the result is still in the domain table.

### Credits

- Internal unit: 100,000 credits per US dollar of provider cost, defined once in
  [`src/lib/quota/constants.ts`](../scribomate-nextjs/src/lib/quota/constants.ts).
- The hold is a worst-case estimate: `maxTokens × 0.7 × output price`
  ([`creditReservation.ts`](../scribomate-nextjs/src/lib/services/jobs/creditReservation.ts)). The
  0.7 factor is a heuristic; its comment says it covers the 95th-percentile response length, and the
  repository contains no measurement behind that figure. Non-LLM operations (speech, images, video)
  have their own estimators in [`src/lib/quota/estimators/`](../scribomate-nextjs/src/lib/quota/estimators/).
- A pipeline reserves its whole worst case up front; each child takes its share from the pipeline's
  pool, and the remainder is refunded at the end. If a child would overdraw the pool,
  `top_up_pipeline_reservation` grows it from the user's available balance and logs a warning, because
  every top-up means an estimate was wrong. See the case study
  [Credit-reservation drift](case-studies/03-credit-reservation-drift.md).
- Every `/initiate` route answers a shortfall with HTTP 402 and
  `{ error: { code: 'INSUFFICIENT_CREDITS', details: { creditsRequired, creditsRemaining } } }`; the
  helper that builds the response requires both numbers, so a route cannot omit them and still compile.

### Idempotency and caching

- An identical request (same user, use case and SHA-256 of the normalised input) within 60 seconds
  returns the running job instead of starting a second one
  ([`idempotency.ts`](../scribomate-nextjs/src/lib/services/jobs/idempotency.ts)). A partial unique
  index on active jobs closes the race between two simultaneous requests: the losing insert is caught
  inside the RPC and answered with the existing job.
- A route may short-circuit before anything is reserved, either to reject a request (409, 422) or to
  return a cached result for unchanged input (`buildCachedShortCircuit`,
  [`cachedShortCircuit.ts`](../scribomate-nextjs/src/lib/services/jobs/cachedShortCircuit.ts)). Caching
  is opt-in and used by three routes: most AI actions are expected to give a different answer each time.

### Following a job in the browser

- **Pattern A**, `postViaJobPipeline`
  ([`src/lib/services/runLLMJob.ts`](../scribomate-nextjs/src/lib/services/runLLMJob.ts)): a promise that
  posts, subscribes and resolves on a terminal state. Callers read like a normal `await`. After five
  minutes it gives up waiting and shows a "still running in the background" notice; the worker carries on.
- **Pattern B**, hooks [`useJob`](../scribomate-nextjs/src/lib/hooks/jobs/useJob.ts) and
  [`usePipelineJob`](../scribomate-nextjs/src/lib/hooks/jobs/usePipelineJob.ts): the component owns the
  subscription, sees intermediate phases, reconnects when the tab becomes visible again and maps pipeline
  rows to a view model through a pure mapper function.
- **Resume after reload.** A reload kills the subscription, so every feature with a background job
  looks for it again on mount: single jobs by book and use case, pipelines by book
  (`resumeForBookId`, for example in
  [`useBookPipeline`](../scribomate-nextjs/src/lib/hooks/agent/useBookPipeline.ts)). The UI then
  re-subscribes.
- Static guards keep the pattern from eroding: polling loops for job status and the pre-refactor
  billing helpers are forbidden by tests
  ([`tests/unit/ci/no-polling-loops.test.ts`](../scribomate-nextjs/tests/unit/ci/no-polling-loops.test.ts),
  [`no-legacy-patterns.test.ts`](../scribomate-nextjs/tests/unit/ci/no-legacy-patterns.test.ts)).

## 5. AI provider layer

- **Own middleware packages.** Models are called through five MIT-licensed packages by the same author:
  `@loonylabs/llm-middleware` (text; 2.32 at the end), `tti-middleware` (images), `tts-middleware`
  (speech), `tta-middleware` (music and sound effects) and `ttv-middleware` (video). They normalise
  providers, regions, retries and usage reporting, so the application never imports a provider SDK for
  these calls.
- **One class per AI task.** About 80 use-case classes extend a small set of base classes
  ([`scribomate-base-ai.usecase.ts`](../scribomate-nextjs/src/usecases/ai-usecases/base/scribomate-base-ai.usecase.ts)).
  A use case declares only `readonly useCase`; token limits, retries and temperature come from one
  central configuration ([`src/shared/config/`](../scribomate-nextjs/src/shared/config/)), and the base
  class injects them. By convention, concrete classes never override them.
- **Tiers, not model names.** Use cases ask for `superBudget`, `allround` or `premium`. The tier resolves
  at runtime to a row in `cfg_models` that carries the model ID, provider, region and price
  ([`model-config.service.ts`](../scribomate-nextjs/src/services/quota/model-config.service.ts),
  [`usecase-model-resolver.ts`](../scribomate-nextjs/src/shared/config/usecase-model-resolver.ts)).
  Switching a model is a migration: the old row is deactivated, a new row takes its tier. Rows are never
  deleted, because usage records join to them by name.
- **Final model mix.** Text on Gemini 3.1 Flash-Lite (`superBudget`) and Gemini 3.8 Flash (`premium`),
  both on Vertex AI's EU multi-region; `allround` requests are served from `superBudget`. A provider path
  for Kimi K2.5 on AWS Bedrock (Stockholm) is implemented but parked: its model row is admin-only.
  Images on Gemini 3.1 Flash Image (EU multi-region), single-voice narration on Gemini 3.8 Flash-Lite
  TTS (EU), multi-voice dialogue on ElevenLabs v3 for admins only.
- **Prompt caching.** System messages are kept byte-stable so Gemini's implicit prefix cache applies;
  anything dynamic goes into the user message.
- **Quality measurement.** [`eval/`](../scribomate-nextjs/eval/) is a separate harness that scores
  candidate models per use case with an LLM judge, records real cost per call and counts grammar errors
  in prose. Generation and judging are separate, resumable phases.

## 6. User files in the user's Google Drive

Reference: [`docs/STORAGE-ARCHITECTURE.md`](../scribomate-nextjs/docs/STORAGE-ARCHITECTURE.md).

Generated files (illustrations, audio, PDF/EPUB, video) are uploaded to the user's own Google Drive under
the narrow `drive.file` scope: the app can only see files it created. Refresh tokens are stored
AES-256-GCM-encrypted ([`token-encryption.ts`](../scribomate-nextjs/src/lib/storage/token-encryption.ts)).
The canonical reference to a file is `metadata.storage` on the export job, not a URL.

Three consumers, three paths:

```mermaid
flowchart LR
  subgraph B["Browser"]
    Show["Display and playback<br/>img, audio, video"]
    Save["Save-as download"]
  end
  subgraph S["App server"]
    Tok["/api/auth/gdrive-token<br/>short-lived access token"]
    Work["Audio merge, PDF images,<br/>video render"]
    IP["/api/storage/internal-proxy<br/>secret header or signed token"]
  end
  GD[("Google Drive")]
  Show -->|"1. get token"| Tok
  Show -->|"2. fetch bytes, cache as blob"| GD
  Save -->|"drive.google.com/uc?export=download"| GD
  Work --> IP --> GD
```

| Consumer | Path | Bytes through the app server |
|---|---|---|
| Display and playback | `buildMediaRef` → typed `MediaRef` → `useGDriveMedia` fetches from the Drive API with the user's token and caches a `blob:` URL | none |
| Save-as | `buildDownloadUrl` → Google's direct download URL | none |
| Server-side processing | `fetchInternalProxy` → `/api/storage/internal-proxy`, compared in constant time against a shared secret | only server-internal |

A raw `<img src={…}>` would bypass this, so an ESLint rule flags every dynamic `src` on `<img>` and
points at `<GDriveImage>`. App-owned assets (Mira card art, adventure music, overlays, sound effects)
live in Supabase Storage buckets. Why the split exists and how it was enforced:
[case study 4](case-studies/04-media-without-the-middleman.md).

## 7. Offline PWA

Reference: [`docs/PWA.md`](../scribomate-nextjs/docs/PWA.md).

- **Production builds only.** The service worker ([`src/sw.ts`](../scribomate-nextjs/src/sw.ts)) is built
  by Serwist, a Webpack plugin, while Next 16 develops with Turbopack. `next.config.ts` applies Serwist
  only when `NODE_ENV=production`, which is why `npm run build` is a Webpack build.
- **Reading offline is automatic, listening offline is explicit.** Two manifest stores in the IndexedDB
  database `scribomate-offline`: `read-manifests` (book text, filled while online, evicted
  least-recently-used when storage passes 80 %) and `book-manifests` (audio the user downloaded on
  purpose, never evicted). Audio blobs sit in the Cache API with per-book reference counting, so a file
  shared by two books survives deleting one of them.
- **Content drift.** When a chapter is re-narrated, the player notices the changed audio timestamp and
  silently replaces the downloaded file.
- **Listening position** is buffered in `localStorage` while offline and flushed on reconnect
  (`user_book_positions`).
- **iOS offline audio is deliberately off**: Safari may delete the cache after seven days of inactivity,
  and a download that silently disappears is worse than none.
- Signed Supabase URLs rotate their token, so the card-image cache matches with `ignoreSearch` and only
  caches status 200, after a one-time failed load had been cached for good as an opaque response.

## 8. Internationalisation and routing

- **The URL is the source of truth.** German, the default, has no prefix (`/pricing`); English lives under
  `/en/` (`/en/pricing`). The proxy rewrites to the `[locale]` segment, the cookie follows the URL, and
  server components take the locale from the route parameter, not from a cookie or header
  ([`src/lib/i18n/locale.ts`](../scribomate-nextjs/src/lib/i18n/locale.ts)).
- **English was switched off at the end, not removed.** `ENABLED_LOCALES` is `['de']` in the final
  state: `/en/` paths redirect with a temporary 307 to their German counterpart and the language
  switchers hide. All English translations and the routing remain; adding `'en'` back to that list
  restores them.
- **Namespaces.** 15 i18next namespaces per language under `public/locales/{de,en}/`. They are
  shallow-merged into one namespace, so a top-level key may live in exactly one file; a second file
  defining the same top-level block silently replaces the first.
- **Content translations** use one `translations` JSONB column per table, keyed by locale, each entry with
  its own `translatedAt`, written read-merge-write so sibling fields survive.
- Known quirk: some client-rendered marketing pages briefly render German before hydrating to English
  ([`docs/i18n-known-issues.md`](../scribomate-nextjs/docs/i18n-known-issues.md)).

## 9. Wizards, characters and the UI system

- **Wizards are configuration.** The book and section creators share a two-column layout: the active step
  on the left (prompt input, results as entity cards), a sidepanel with every step's progress on the
  right. A wizard is a config file (steps, step-to-use-case mapping) plus a registry entry; the generic
  `useWizard` hook does navigation and persistence
  ([`docs/WIZARD-ARCHITECTURE.md`](../scribomate-nextjs/docs/WIZARD-ARCHITECTURE.md)).
- **One canonical character.** Characters live in `cnt_entities`, world-global, so a series keeps them
  consistent. Overrides stack in three levels: variant details over book-level overrides over the base
  record ([`docs/CHARACTER-DATA-MODEL.md`](../scribomate-nextjs/docs/CHARACTER-DATA-MODEL.md)).
- **Design tokens.** Components use semantic tokens (`bg-panel`, `text-text-primary`, `border-border`)
  instead of light/dark colour pairs; lint warns on hardcoded pairs
  ([`docs/design-tokens.md`](../scribomate-nextjs/docs/design-tokens.md)).
- **One mobile breakpoint.** Layouts switch at `lg` (1024 px), with no intermediate `sm`/`md` grid steps
  ([`docs/MOBILE-LAYOUT.md`](../scribomate-nextjs/docs/MOBILE-LAYOUT.md)).

## 10. Data model

47 tables in the `public` schema (counted in the generated
[`database.types.ts`](../scribomate-nextjs/src/lib/supabase/database.types.ts)), named by
responsibility rather than by what they reference:

| Prefix | Tables | Meaning | Examples |
|---|---:|---|---|
| `cnt_` | 10 | Content the author produced | `cnt_books`, `cnt_book_sections`, `cnt_entities`, `cnt_adventures` |
| `user_` | 9 | Any user state, **including per-content state** | `user_profiles`, `user_book_positions`, `user_adventure_sessions`, `user_mira_cards` |
| `sys_` | 4 | System jobs and operations | `sys_jobs_llm`, `sys_jobs_pipeline`, `sys_jobs_export` |
| `bill_` | 12 | Credits, purchases, usage, partners | `bill_quota_balances`, `bill_credit_ledger`, `bill_usage_logs` |
| `cfg_` | 2 | Configuration | `cfg_models`, `cfg_mira_card_rarities` |
| `sess_` | 2 | Working sessions | `sess_whiteboard`, `sess_ai_assistant` |
| `aud_` | 3 | Audit records | `aud_tos_acceptances`, `aud_deletion_log` |
| `cms_` | 3 | Editorial content | `cms_channels`, `cms_blog_posts` |
| `seo_` | 2 | Keyword research | `seo_keyword_signals` |

The rule of thumb: "Did the author write it?" goes to `cnt_`; "Is it a user's behaviour or state?" goes to
`user_`, even if it has a foreign key to a `cnt_` row. Two tables violated this and were renamed
([`20260526100000_rename_user_state_tables.sql`](../scribomate-nextjs/supabase/migrations/20260526100000_rename_user_state_tables.sql)).

Other conventions:

- **JSONB for evolving documents** (`cnt_books.book_data`, `cnt_adventures.skeleton`), validated by Zod at
  the API boundary.
- **Two currencies, strictly apart.** Credits can be bought and pay for model calls; the Mira Cards
  "dust" is earned in play and can never be bought. Opening the daily card pack is one database function
  that locks the day's row, so a pack cannot be opened twice on the same day.
- **Migrations** are plain SQL in `supabase/migrations/` (211 files, January to November 2026). Earlier
  history was squashed into a baseline; the `_archive*` and `_rollback` folders are not applied.

## 11. Security model

Four layers, each with its own guard:

| Layer | Rule | Guard |
|---|---|---|
| Rows | Row-level security on every table; cross-user attack tests against the API | [`tests/security/rls-cross-user.test.ts`](../scribomate-nextjs/tests/security/rls-cross-user.test.ts), `rls-isolation.test.ts` |
| Direct database access | What a browser session may do past the API is an allowlist: callable `SECURITY DEFINER` functions, writable tables and commands, writable profile columns | [`tests/shared/clientPrivileges.ts`](../scribomate-nextjs/tests/shared/clientPrivileges.ts), static and live tests ([case study 2](case-studies/02-browser-privilege-allowlist.md)) |
| Service-role reads | The rule: a service-role read in a route filters by owner or follows `requireBookAccess`; the job orchestrators apply the check themselves. Not every call site is proven to follow it (see [Known gaps](#14-known-gaps-in-the-final-state)) | `npm run audit:auth:strict` (heuristic; fails on the final state), orchestrator gate tests ([case study 1](case-studies/01-ownership-gate.md)) |
| Routes | Session required unless the route is on the proxy's public list and authenticates itself; admin routes check the role server-side | `auth-sweep.test.ts` and the other suites listed in [`tests/security/OVERVIEW.md`](../scribomate-nextjs/tests/security/OVERVIEW.md) |

The security tests run against the real local Supabase. The privilege suite asserts every attack twice:
the request must fail, and the data, read back through `psql` rather than through the API that was
attacked, must be unchanged.

## 12. EU data residency

In the final state (from November 2026), every model call that ordinary users could trigger ran in an EU
or EEA region. Before that, single-voice speech ran in a US region (see the speech item below). The
residency rule is a tested property rather than a convention:

- A database test asserts that every active text and image model is either admin-only or pinned to an EU
  region, with an explicit region allowlist that excludes the UK and Switzerland
  ([`tests/integration/db/cfg-models-eu-safety.test.ts`](../scribomate-nextjs/tests/integration/db/cfg-models-eu-safety.test.ts)).
- Active Vertex text models carry a single `region` and no region rotation, so retries stay in-region and
  can never fall back to `global`.
- Guard tests read the **installed** middleware and fail if a dependency version would route the
  standard image model to Google's global endpoint
  ([`tests/unit/tti/flashImageEuRoutingGuard.test.ts`](../scribomate-nextjs/tests/unit/tti/flashImageEuRoutingGuard.test.ts)).
  Older middleware did exactly that without any error.
- The speech region is a code constant (`GEMINI_TTS_REGION = 'eu'` in
  [`src/lib/voice/constants.ts`](../scribomate-nextjs/src/lib/voice/constants.ts)), not an environment
  variable: the middleware's default is a US region, and a missing variable would have moved processing
  to the USA without a sound. Single-voice speech itself ran in a US region until November 2026, when
  it moved to the Gemini 3.8 speech models on the EU multi-region
  ([`docs/TTS-ARCHITECTURE.md`](../scribomate-nextjs/docs/TTS-ARCHITECTURE.md)).
- Non-EU options (multi-voice dialogue, some image models) are admin-only, enforced on the server by
  `validateModelAccess`, not just hidden in the UI.

## 13. Testing strategy

| Layer | Where | Needs |
|---|---|---|
| Unit and hooks | `tests/unit/`, `tests/hooks/` | nothing |
| API route handlers | `tests/api/` | nothing; Supabase and models are mocked |
| Database integration | `tests/integration/db/` | local Supabase |
| Live model calls | `tests/integration/**/*.live.test.ts` | a billed Google Cloud project; opt-in only |
| Security | `tests/security/` | local Supabase, partly the dev server |
| End-to-end | `tests/e2e/` (Playwright, six browser and device projects) | dev server |

Working rules that shaped the suite:

- **Seconds, not minutes, for the everyday loop.** `npm run test:changed` runs only tests affected by the
  uncommitted change; the full Vitest suite took about five minutes at the end.
- **Guards for invariants that break silently.** Many tests are not about behaviour but about keeping a
  rule true: no definer function without a revoke, no `<img>` around user media, no polling loop, every
  self-authenticating route reachable, every active model in the EU, cost estimators and workers using
  the same formula. Several of them are textual checks over source or migration files, so they run in the
  fast lane without Docker.
- **Red first.** Bug fixes come with a test that failed before the fix. Case study 6 shows why the red
  phase matters: [Tests that were green for the wrong reason](case-studies/06-green-for-the-wrong-reason.md).
- **Live model tests never run automatically.** They cost money; they exist for the job lifecycle
  (reservation, refund on failure, idempotency, insufficient credits, pipeline mid-failure) and for the
  Adventure engine, and are run by hand when those paths change.

## 14. Known gaps in the final state

Recorded so that nobody mistakes them for intent:

- **Generated files need Google Drive.** Storage has a single source of truth, `readStorageConfig()`,
  which defaults to `google_drive` and rejects the removed `supabase` backend with a clear error; a guard
  test (`tests/unit/ci/storage-provider-single-source.test.ts`) keeps scattered reads from coming back.
  There is no local storage backend, so illustrations, audio and video require a connected Google account.
  Two generation paths still check the Drive token only after the paid step (admin-only multi-voice
  dialog audio, Illustrated Book Lite).
- **Older documents drift.** `docs/TESTING.md` still carries test counts from December 2025;
  `docs/STORAGE-ARCHITECTURE.md` lists an internal-proxy 401 as open although `src/proxy.ts` has since
  added the route to its public list; parts of `llm-jobs.md` still name Story Spark, the feature Mira
  Cards replaced in May 2026.
- **A stale comment in the dice module** still mentions an LLM-side `requestRoll` field that no longer
  exists; rolls are triggered only by the engine
  ([case study 5](case-studies/05-the-model-narrates-the-engine-decides.md)).
- The login page offers Google sign-in only; the seeded password users exist for the automated suites.
- **Service-role reads the audit cannot verify.** `scripts/audit-service-role-routes.ts` on the final
  tree: 275 route files, 43 `createJobServiceClient()` call sites, 13 verified, 30 unverified, so
  `npm run audit:auth:strict` exits 1. "Unverified" means the script's text heuristic (an
  `.eq('user_id', …)` within 20 lines after, or `requireBookAccess()` within 100 lines before) did not
  match. All 30 sit in 25 `/initiate` route files; whether the orchestrator's own check covers each of
  them was not reviewed call site by call site. Each of the 30 needs a reviewed reason or a fix before anyone relies on the rule above;
  `npm run audit:auth` lists them.

## 15. Further reading

- [Engineering case studies](README.md#case-studies) and [project history](HISTORY.md)
- Developer docs in [`scribomate-nextjs/docs/`](../scribomate-nextjs/docs/), indexed with their language in
  [docs/README.md](README.md)
- [`tests/security/OVERVIEW.md`](../scribomate-nextjs/tests/security/OVERVIEW.md) (every security test by
  file) and [`tests/integration/llm-routes/README.md`](../scribomate-nextjs/tests/integration/llm-routes/README.md)
  (live job-lifecycle coverage)
