# Scribomate

[![CI](https://github.com/loonylabs/scribomate/actions/workflows/ci.yml/badge.svg)](https://github.com/loonylabs/scribomate/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**An AI-assisted studio for personalised children's books and audiobooks.**
Next.js 16 · React 19 · TypeScript · Supabase (Postgres, Auth, Realtime) · Vertex AI (EU) · Remotion · PWA

<div align="center">
<table>
  <tr>
    <td align="center" valign="top">
      <img src="docs/screenshots/mira-cards.gif" width="400" alt="Browsing the Mira card collection"><br>
      <b>Mira Cards</b> – browsing the card collection
    </td>
    <td align="center" valign="top">
      <img src="docs/screenshots/listen-player.gif" width="400" alt="Reading a book, then opening its audiobook player"><br>
      <b>Reader and audiobook player</b> – from reading to listening
    </td>
  </tr>
</table>
</div>

Scribomate helped parents create bedtime stories made for their own child: a story idea is developed in a
conversation, written chapter by chapter, illustrated, and turned into a multi-voice audiobook that can be
played offline. Around the books sit two playful formats for children: a daily ritual of collectible story
cards that seed new stories, and, as an experiment, small playable text adventures generated from a finished book. The product
shipped in German; an English translation of the UI exists in the code but was never switched on. It was
designed and built by one developer.

> [!IMPORTANT]
> **Status: discontinued in December 2026.** The hosted service has been shut down and there is no public
> instance. The code is published as a reference and portfolio project and is not actively maintained.
> It can still be run locally (see [Running it locally](#running-it-locally)), with your own Google Cloud
> project for the AI features.

---

## Contents

- [Feature tour](#feature-tour)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Engineering highlights](#engineering-highlights)
- [By the numbers](#by-the-numbers)
- [Tech stack](#tech-stack)
- [Documentation](#documentation)
- [Running it locally](#running-it-locally)
- [Repository layout](#repository-layout)
- [Third-party licences](#third-party-licences)
- [Legal texts and statements are placeholders](#legal-texts-and-statements-are-placeholders)
- [Using this as a base](#using-this-as-a-base)
- [Contributing and security](#contributing-and-security)
- [License and author](#license-and-author)

---

## Feature tour

**Whiteboard - brainstorming in a conversation.** The author develops a story idea with an AI partner,
choosing a strategy: open dialogue, decomposing an inspiring story into its "DNA", or a burst of wild
ideas. The conversation is then extracted into a structured concept (characters, setting, plot).

**Book and section wizards.** A step-by-step book creator (genre, setting, audience, narrative style,
plot, characters) and a section creator that writes each chapter as a small pipeline: story beats, draft,
critique, rewrite, summary. Characters live in a shared world model with per-book overrides, so the same
character stays consistent across a series.

**Export Studio.** One place for every output format:
- PDF and EPUB (rendered with headless Chromium)
- **Multi-voice audiobooks**: dialogue is parsed and every character is cast to a voice; text is
  synthesised per chapter, merged and mastered with ffmpeg, and played in a fullscreen player
- Illustrations: character references, per-scene images, variants and masked edits
- Story videos composed with Remotion from illustrations and narration
- "Illustrated Book Lite": a short illustrated picture book in one run

**Mira Cards.** A daily collecting ritual for children: each day a small pack of new cards (heroes, places,
conflicts, objects, virtues), opened atomically in one database function. Cards become stories in two
ways: pick one of a few curated "Tonight" pitches, or combine cards in a slot builder (or roll for a fully
random mix). A second, non-purchasable in-game currency, earned from duplicate pulls, is kept strictly
apart from the paid credits.

**Adventure Mode (experimental).** A finished book becomes a small playable adventure with six verbs (look, talk, take,
give, use, dare) and a six-sided die. The game engine owns all rules: dice are rolled server-side in code,
never by the model, and game state only changes through code-defined events and pre-generated outcomes;
events that reference anything outside the adventure's generated skeleton are dropped. The language model
only narrates: its output schema for a turn is a single narration string.

**Offline-capable PWA.** Installable; books can be read offline automatically and audiobooks downloaded
explicitly for offline listening (service worker plus IndexedDB, with eviction rules for text but not for
downloaded audio).

**German, with English prepared.** The app and the marketing pages are fully internationalised (German
default without URL prefix, English routed under `/en/`), and books can be translated chapter by chapter.
The English UI was switched off before launch: `ENABLED_LOCALES` in `src/lib/i18n/locale.ts` lists only
`de`, so `/en/` redirects to German. Adding `'en'` there turns it back on.

## Screenshots

Captured from a local instance with the author's own AI-generated books (the UI is German).

<div align="center">
<table width="100%">
  <tr>
    <td align="center" valign="top">
      <img src="docs/screenshots/reader.webp" width="760" alt="Reader with the English demo book (the demo book that ships with the seed)"><br>
      <b>Reader</b> – the English demo book that ships with the seed
    </td>
  </tr>
</table>
</div>

<div align="center">
<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/audiobook-player.webp" width="380" alt="Fullscreen audiobook player"><br>
      <b>Audiobook player</b> – illustrated cover, chapters, offline download
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/export-studio.webp" width="380" alt="Export Studio: chapter text, multi-voice audio and illustrations"><br>
      <b>Export Studio</b> – per-chapter text, audio and scene illustrations with character and location tags
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/whiteboard.webp" width="380" alt="Whiteboard: finished story with chapters"><br>
      <b>Whiteboard</b> – a story developed in conversation, 15 chapters
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/mira-cards.webp" width="380" alt="Mira Cards hub"><br>
      <b>Mira Cards</b> – daily pack, collection, magic dust
    </td>
  </tr>
</table>
</div>

<div align="center">
<table>
  <tr>
    <td align="center" valign="top">
      <img src="docs/screenshots/audiobook-player-mobile.webp" width="240" alt="Audiobook player on a phone"><br>
      <b>Audiobook player</b> on a phone
    </td>
    <td align="center" valign="top">
      <img src="docs/screenshots/mira-cards-mobile.webp" width="240" alt="Mira card collection on a phone"><br>
      <b>Mira Cards</b> collection on a phone
    </td>
  </tr>
</table>
</div>

## Architecture

```mermaid
flowchart LR
  subgraph Client["Browser / installable PWA"]
    UI["React 19 UI<br/>App Router pages"]
    SW["Service worker + IndexedDB<br/>offline books and audio"]
  end

  subgraph Server["Next.js 16 server (Node.js)"]
    PX["proxy.ts<br/>session, locale routing,<br/>public-route allowlist"]
    API["API route handlers<br/>Zod-validated"]
    ORCH["Job orchestrators<br/>LLM, pipeline, export"]
    UC["AI use cases<br/>one class per task"]
    EXP["Export workers<br/>PDF/EPUB, ffmpeg audio,<br/>Remotion video"]
  end

  subgraph SB["Supabase"]
    PG[("Postgres<br/>RLS + locked-down RPCs")]
    AUTH["Auth<br/>Google sign-in"]
    RT["Realtime"]
    STO["Storage<br/>app-owned assets"]
  end

  subgraph AI["AI providers, EU regions"]
    VX["Vertex AI: Gemini<br/>text, images, speech"]
    BR["AWS Bedrock<br/>optional text tier"]
  end

  GD["User's own Google Drive<br/>OAuth scope drive.file"]

  UI -->|"fetch /api/*"| PX --> API --> ORCH
  ORCH -->|"reserve / commit / refund credits"| PG
  ORCH --> UC
  UC -->|"@loonylabs/*-middleware"| VX
  UC --> BR
  ORCH --> EXP
  EXP -->|"generated files"| GD
  PG --> RT
  RT -->|"job status"| UI
  UI -->|"media playback"| GD
  UI --> AUTH
  SW -.-> UI
```

**Request path.** Browser calls to the API go through one fetch wrapper (`apiFetch`, enforced by a lint
rule), which also compares app-version headers so an outdated installed PWA is forced to reload after a
breaking change. `proxy.ts` (Next 16's successor to middleware) checks the session, routes locales and
keeps an explicit allowlist of public routes. Handlers validate input with Zod and talk to Supabase; the
browser reads its own rows directly under row-level security.

**AI jobs are fire-and-forget.** Every AI action is a job row in `sys_jobs_llm` (single calls) or
`sys_jobs_pipeline` (multi-step runs whose steps are `sys_jobs_llm` children); file exports have their own
job table. The browser gets a job ID immediately and follows the row over Supabase Realtime, so a reload
can pick a running job back up.

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant R as /initiate route
  participant DB as Postgres (RPCs)
  participant W as Background worker
  participant AI as Vertex AI
  B->>R: POST /api/.../initiate
  R->>R: validate, authenticate, check book ownership, estimate worst-case cost
  R->>DB: create_llm_job_with_reservation (insert job + hold credits, one transaction)
  DB-->>R: job id, or 402 INSUFFICIENT_CREDITS
  R-->>B: job id (worker continues in the background)
  R-)W: start worker
  W->>AI: use case via @loonylabs/llm-middleware
  W->>DB: write result to the domain table, then commit_credits (actual cost)
  Note over W,DB: on any failure: refund_credits. A pg_cron job fails and refunds jobs stuck in "running".
  DB--)B: Realtime update, the UI renders the result
```

**AI provider layer.** The application talks to models through five MIT-licensed npm packages written by
the same author: [`@loonylabs/llm-middleware`](https://www.npmjs.com/package/@loonylabs/llm-middleware)
(text), `tti-middleware` (images), `tts-middleware` (speech), `tta-middleware` (music and sound effects)
and `ttv-middleware` (video). Use cases never name a model: they ask for a tier (`superBudget`,
`allround`, `premium`), and the tier resolves to a model row in the `cfg_models` table, including its
region. Model rows are never deleted, so historical usage records keep their joins. Default text, image
and speech models run on Gemini via Vertex AI in EU regions. A Kimi K2.5 model on AWS Bedrock (Stockholm)
stays configured for administrators only; for users the middle tier resolves to the budget Gemini model.

**User files stay with the user.** Generated illustrations, audio, PDFs and videos are written to the
user's own Google Drive under the narrow `drive.file` scope (the app only sees files it created). Refresh
tokens are stored AES-256-GCM-encrypted. The browser plays media directly from Google; server-side
consumers (audio merging, video rendering) go through a secret-protected internal proxy.

## Engineering highlights

### Security
- **Row-level security as the base layer**, verified by cross-user attack tests
  ([`tests/security/rls-cross-user.test.ts`](scribomate-nextjs/tests/security/rls-cross-user.test.ts),
  `rls-isolation.test.ts`): one user's books must be invisible and undeletable for another.
- **What a browser session may do directly in the database is an explicit allowlist**
  ([`tests/shared/clientPrivileges.ts`](scribomate-nextjs/tests/shared/clientPrivileges.ts)). RLS restricts
  rows, not columns, and Supabase grants `EXECUTE` on every new function to the public roles. A self-audit
  found `SECURITY DEFINER` functions that the public anon key could call; a lockdown migration revoked
  them. Since then:
  - a static guard test fails whenever a migration adds a definer function without revoking public access
    ([`securityDefinerLockdown.test.ts`](scribomate-nextjs/tests/unit/supabase/securityDefinerLockdown.test.ts));
  - an attack suite against the real local database
    ([`db-client-privileges.test.ts`](scribomate-nextjs/tests/security/db-client-privileges.test.ts))
    asserts every attack twice: the request must fail, **and** the database, read back over a different
    path (psql instead of the REST API), must be unchanged.
- **Service-role reads need an ownership check.** An audit script walks every API route and flags each
  service-role client call that has no nearby ownership filter or `requireBookAccess` gate
  (`npm run audit:auth:strict` fails on any unverified call site). The job orchestrators apply the book
  ownership gate automatically, and regression tests guard the single `extractBookId` helper they rely on
  against IDOR mistakes.
- Cron and webhook routes authenticate themselves and fail closed when their secret is missing; a test
  checks that every such route is reachable past the session proxy.

### Reliability
- **Job resume after reload**: single jobs are found again by book and use case, pipelines by book, and
  the UI re-subscribes to their Realtime updates.
- **Idempotent initiation**: an identical request within 60 seconds returns the existing job (prompt hash
  plus a unique index for the race).
- **Credit-reservation drift guard**: the cost estimate and the actual pipeline steps resolve models
  through the same helper, so the reservation cannot silently differ from what the pipeline spends;
  a top-up RPC remains as a logged safety net, and every top-up is a warning in the logs.
- Failures refund the reservation; a domain write happens **before** credits are committed, so a failed
  write never charges the user.
- Startup diagnostics report an incomplete payment configuration (including a known misspelled variable
  prefix) at boot instead of at the first purchase.

### EU data residency as a tested property
- A database test asserts that every active image and text model is either admin-only or pinned to an
  EU/EEA region; UK and Swiss regions are deliberately excluded
  ([`cfg-models-eu-safety.test.ts`](scribomate-nextjs/tests/integration/db/cfg-models-eu-safety.test.ts)).
- A guard test fails if the installed image middleware would send the standard image model to Google's
  global endpoint instead of the EU multi-region
  ([`flashImageEuRoutingGuard.test.ts`](scribomate-nextjs/tests/unit/tti/flashImageEuRoutingGuard.test.ts)).
- The speech region is fixed in code, not in configuration. Non-EU options such as the multi-voice
  dialogue synthesis are gated to admins on the server, not just hidden in the UI.

### LLM quality measurement
An evaluation harness in [`eval/`](scribomate-nextjs/eval/) scores candidate models per use case
(brainstorming, story concept, chapter prose) on an absolute 0-10 rubric with an LLM judge, records real
cost per call, and counts grammar errors per 1,000 words with LanguageTool for prose. Generation and
judging are separate, resumable phases, so judge prompts can be iterated without paying for new
generations. Its results drove model and reasoning-level choices (for example, a small amount of reasoning
helped the smallest model while it did not help the larger one).

### Testing pyramid

| Layer | Files | Runs |
|---|---:|---|
| Unit (incl. hooks) | 463 | Vitest, no services needed |
| API route handlers (Supabase and models mocked) | 111 | Vitest |
| Integration (local Postgres, live model calls) | 56 | DB tests need local Supabase; the 37 `*.live.test.ts` files call real models and only run on demand |
| Security (RLS, privileges, auth sweeps) | 12 | local Supabase; the API-level files also need the dev server |
| End-to-end | 35 | Playwright, six browser and device projects |

The everyday loop runs only the tests affected by uncommitted changes (`npm run test:changed`).

## By the numbers

Measured on this published tree (2026-12-07); "approx." marks rounded values.

| | |
|---|---:|
| TypeScript/TSX source files in `src/` | approx. 2,100 |
| Lines in those files (incl. comments and blank lines) | approx. 400,000 |
| Test files (`*.test.*`, `*.spec.*`) | 679 |
| Lines of test code (TS/TSX under `tests/`) | approx. 155,000 |
| SQL migrations | 211 |
| API route handlers (`src/app/api/**/route.ts`) | 275 |
| Pages (`page.tsx`) | 70 |
| AI use-case classes | approx. 80 |
| i18n namespaces per language (DE/EN) | 15 |

## Tech stack

| Area | Technology |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript (strict) |
| UI | Tailwind CSS 4 with semantic design tokens, Framer Motion, TipTap 3 editor, Vaul bottom sheets |
| Data and auth | Supabase: Postgres 17, Auth (Google OAuth; optional email + password for local setups), Realtime, Storage; pg_cron |
| Validation | Zod 4 at every API boundary |
| AI | `@loonylabs/llm-middleware`, `tti-`, `tts-`, `tta-`, `ttv-middleware`; Vertex AI Gemini (text, images, speech, Veo video); AWS Bedrock (admin-only model) |
| Media | Remotion 4 (video), ffmpeg via `ffmpeg-static` (audio merge and mastering), Puppeteer (PDF/EPUB rendering), pdf.js |
| Storage | Google Drive API (`drive.file`) for user files |
| Offline | Serwist service worker, IndexedDB |
| i18n | i18next / react-i18next (German, English) |
| Payments, e-mail | Lemon Squeezy (credit packs), Brevo (transactional mail) |
| Testing | Vitest 4, Testing Library, Playwright |
| Hosting (historical) | Railway (app), Supabase Cloud (database) |

## Documentation

- [Architecture](docs/ARCHITECTURE.md): components, the AI job system, storage in the user's Google Drive,
  offline PWA, data model, security and testing strategy.
- [Engineering case studies](docs/README.md#case-studies): six real problems, each with investigation, fix
  and the test that keeps it fixed.
- [Project history](docs/HISTORY.md): from the first commit to the shutdown, with measured commit counts
  per phase.
- [All documentation](docs/README.md), including the developer docs in `scribomate-nextjs/docs/`.

## Running it locally

There is no hosted demo. Running Scribomate yourself takes one command for the app and the demo book; AI
generation and file output need your own Google Cloud setup. This section says what each part needs.

**What works with what**

| You provide | You get |
|---|---|
| Docker + Node 22 | the app, local database with all migrations, a seeded demo book, email + password sign-in as a test user, the unit/API/DB/security test suites (the DB and security suites expect the default `project_id` `scribomate-backend` and API port 54321 from `supabase/config.toml`) |
| + a Google OAuth client (free) | Google sign-in (needed for the Drive scope below) |
| + Google Drive API on that client | any feature that produces a file (illustrations, audio, PDF/EPUB, video) |
| + a **billed** Google Cloud project with Vertex AI and a service account | all AI generation |
| Lemon Squeezy, Brevo, other providers | optional; the app starts without them |

**Prerequisites:** Node.js 22 (pinned in `scribomate-nextjs/.node-version`; Node 24 also works, tested
2026-12-07), Docker running (for local Supabase), Git.

```bash
git clone https://github.com/loonylabs/scribomate.git
cd scribomate/scribomate-nextjs
npm run setup          # checks Node + Docker, installs, starts Supabase, writes .env.local, prints how to sign in
npm run dev            # http://localhost:3000
```

`npm run setup` works on Windows, macOS and Linux (plain Node, no bash or openssl). It runs `npm ci` only if
`node_modules` is missing or stale, starts the local Supabase stack (the first start pulls about 10 GB of
Docker images), and writes `.env.local` from `.env.example` with the Supabase keys, freshly generated secrets
and the app URL. It never starts Docker for you and never overwrites an existing `.env.local` (`--force`
replaces it after making a backup). Options: `--port 3300` if port 3000 is taken (it sets
`NEXT_PUBLIC_APP_URL` to match; then run `npm run dev -- --port 3300`), `--skip-install`, and `--start` to run
the dev server at the end. Setup also loads the shipped voice previews (44 short MP3 samples in
`scribomate-nextjs/supabase/seed-assets/voice-previews/`) into the local storage bucket, so the voice picker
plays without any API key; re-running it skips what is already there.

**After setup**
1. Open `http://localhost:3000` (not `127.0.0.1`).
2. Sign in as `e2e-approved@scribomate.test`; the local-only password is in `supabase/seed.sql`. In the login
   dialog, **tick the consent checkbox first** - the sign-in button stays disabled until you do - then use the
   email + password form.
3. Open the demo book, *The Monocle in the Mud*, directly:
   `http://localhost:3000/whiteboard/conversation?bookId=de300000-0000-4000-b0d1-000000000001`, or its
   audiobook page `http://localhost:3000/listen?bookId=de300000-0000-4000-b0d1-000000000001` (the book has no
   audio or illustrations; those live in the author's Google Drive).
4. AI generation (new text, images, speech) needs your own billed Google Cloud project: see step 5 below.

Google sign-in is off by default for local clones (`NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=false`). To enable it, set the flag to `true` and configure Google OAuth in Supabase (step 3 below). Restart the dev server after changing flags (rebuild for production).

The demo book was loaded by the database seed on the first `supabase start`. The manual way, which is what
`npm run setup` automates, follows (replace `3000` with your port if you changed it):

1. **Local Supabase.** `npx supabase start` uses the CLI from the dev dependencies and
   `supabase/config.toml`. On a fresh instance the CLI applies the migrations in `supabase/migrations/`
   and runs `supabase/seed.sql` plus `supabase/seed-demo.sql`. The demo seed adds one complete English
   book, *The Monocle in the Mud* (five chapters, characters, world, the brainstorming session that
   produced it), owned by the test user `e2e-approved@scribomate.test`; it has no illustrations or audio,
   because those live in the author's Google Drive. `npx supabase db reset` rebuilds the database the same
   way and deletes all local data.
2. **Environment.** `npm run setup` does this for you; by hand, copy `.env.example` to `.env.local`, then
   run `npx supabase status -o env` and copy `API_URL` → `NEXT_PUBLIC_SUPABASE_URL`, `ANON_KEY` →
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SERVICE_ROLE_KEY` → `SUPABASE_SERVICE_ROLE_KEY` **without the
   surrounding quotes** (the Publishable/Secret keys from the plain `npx supabase status` table work too).
   Set `NEXT_PUBLIC_APP_URL=http://localhost:<port>` (the port you will start the dev server on) and generate
   `INTERNAL_PROXY_SECRET` and `STORAGE_TOKEN_ENCRYPTION_KEY` (64 hex characters each, e.g.
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Every variable is explained in
   [`.env.example`](scribomate-nextjs/.env.example).
3. **Sign-in without Google (recommended for a first run).** Keep
   `NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN=true` in `.env.local` (it is in the template; the variable is read
   when the dev server starts or the app is built). The login dialog then shows an email + password form
   (tick the consent checkbox first; the sign-in button is disabled until you do). Sign in as `e2e-approved@scribomate.test` (owns the demo book) or
   `e2e-admin@scribomate.test` for the admin pages; their local-only passwords are in
   `supabase/seed.sql`. Accounts you create yourself start as *pending*: approve them as the admin under
   Admin → Beta Users, or set `user_profiles.account_status = 'approved'`. `npx supabase start` does not
   need Google credentials; the CLI only warns that `GOOGLE_OAUTH_CLIENT_ID` is unset. Password users have
   no Google Drive connection, so an orange "Google Drive connection has expired" banner appears; that is
   expected and can be dismissed.
   **Sign-in with Google (optional).** Provide `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` (in
   your shell or `supabase/.env`, gitignored) for a "Web application" OAuth client with the redirect URI
   `http://127.0.0.1:54321/auth/v1/callback`. Google sign-in is also what grants the Drive scope that the
   file-producing features need.
4. **Files in Google Drive.** Google Drive is the only storage backend and the default. Enable the Google
   Drive API in the project of your OAuth client, put the same client ID and secret into
   `NEXT_PUBLIC_SUPABASE_GOOGLE_CLIENT_ID` / `SUPABASE_GOOGLE_CLIENT_SECRET`, and generate
   `STORAGE_TOKEN_ENCRYPTION_KEY`. Sign-in requests the `drive.file` scope.
5. **AI generation.** Create or choose a Google Cloud project with billing, enable the Vertex AI API, create
   a service account allowed to call Vertex AI, and point `GOOGLE_APPLICATION_CREDENTIALS` at its JSON
   key; set `GOOGLE_CLOUD_PROJECT`. Every call costs money on your Google Cloud bill. Inside the app, AI
   calls are paid with internal credits: the seeded test users have a small balance; for your own account,
   raise `credits` in `bill_quota_balances` via Supabase Studio (`http://127.0.0.1:54323`).
6. **Payments and e-mail** are optional. Without Lemon Squeezy variables the server logs a configuration
   error at start and keeps running; leave `NEXT_PUBLIC_PAYMENTS_LIVE=false`.

**Notes**
- Open the app at `http://localhost:<port>`, not `127.0.0.1`: the dev server binds to `localhost`,
  and the locale rewrites loop on the other host name.
- `npm run build` is a Webpack build (required by the service-worker plugin) and raises the Node heap to
  8 GB, because the type-check pass otherwise runs out of memory.
- More developer detail (scripts, test strategy, docs): [`scribomate-nextjs/README.md`](scribomate-nextjs/README.md).

## Repository layout

```
scribomate/
├── scribomate-nextjs/          the application (Next.js)
│   ├── src/                    app routes, components, services, AI use cases
│   ├── supabase/migrations/    database schema history (SQL)
│   ├── tests/                  unit, API, integration, security, E2E
│   ├── eval/                   LLM evaluation harness
│   ├── docs/                   developer documentation
│   └── scripts/                build, test and maintenance scripts
├── package.json                convenience wrapper (scripts cd into scribomate-nextjs/)
└── LICENSE
```

## Third-party licences

The source code in this repository is MIT-licensed. Some dependencies come with their own terms:

- **Remotion** (story-video rendering) is source-available, not open source: it is free for individuals
  and small companies, and larger companies need a paid company licence. Check
  [remotion.dev/license](https://www.remotion.dev/license) before reusing the video export.
- **ffmpeg-static** is GPL-3.0-or-later. Its install script downloads a prebuilt ffmpeg binary at
  `npm install`; the binary is not part of this repository, and the app runs it as a separate process.
- At runtime the speech middleware uses `@breezystack/lamejs` (LGPL-3.0) for MP3 encoding, Remotion uses
  `mediabunny` (MPL-2.0), and `sharp` ships LGPL-licensed libvips binaries.
- The `@loonylabs/*` middleware packages are MIT-licensed and published on npm by the same author.
- The voice-preview audio in `scribomate-nextjs/supabase/seed-assets/voice-previews/` was generated by the
  author with Google Vertex AI Gemini TTS and is provided like the rest of the content in this repository,
  with no promise beyond that.

The full list of direct dependencies and their licences is in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Legal texts and statements are placeholders

The legal pages (terms, privacy policy, imprint, withdrawal instruction), the consent wording, the
privacy and payment answers in the FAQ, the landing page's privacy and security statements, the About
page and the footer ship as placeholders or templates. Where product copy still describes behaviour
(hosting regions, model providers, deletion, refunds), it describes the original hosted service as it
was run, and is not an assurance for anyone running a fork. Whoever operates a copy writes and reviews
their own texts and makes their own statements.

The production domain `scribomate.ai` is also hard-coded in places a fork must change (all paths below
`scribomate-nextjs/src/`):

- routing and SEO: `proxy.ts` (always accepts the `scribomate.ai` / `www.scribomate.ai` hosts),
  `app/robots.ts`, the JSON-LD components (`components/seo/OrganizationJsonLd.tsx`,
  `components/Blog/BlogArticleJsonLd.tsx`, `components/Channels/ChannelBookJsonLd.tsx`);
- URL fallbacks when `NEXT_PUBLIC_APP_URL` is unset: `app/layout.tsx`, `lib/seo/hreflang.ts`,
  `lib/email/templates/termsChangeNotice.ts`;
- text written into users' exports and images: the default backlink in
  `components/shared/ExportStudio/SEOMetadataModal.tsx` and `SeriesPlaylistSeoModal.tsx` (plus input
  placeholders there and in `SEOMetadataModalParts/SeoGeneralTab.tsx` / `SeoSocialTab.tsx`), the default
  audio artist in `components/shared/ExportStudio/detail/BookAudioDetail.tsx`, the TikTok caption
  fallback in `usecases/ai-usecases/seo/generate-book-tiktok.usecase.ts`, and the domain drawn on the
  Open Graph image in `lib/landing/og-design.tsx`;
- the affiliate store host `scribomate.lemonsqueezy.com` in `lib/lemon-squeezy/affiliates.ts`.

The contact address `info@scribomate.ai` appears too: the FAQ page (`app/(marketing)/[locale]/faq/FaqClient.tsx`)
and an error message in `app/(app)/settings/account/page.tsx`.

## Using this as a base

**What the licence covers.** The [MIT licence](LICENSE) covers the source code and the Mira card artwork
(the card images under `scribomate-nextjs/public/landing/mira-cards/`, generated with AI by the author).

**What it does not cover.** The name "Scribomate" and the Scribomate logo are **not** licensed under MIT;
all rights in them are reserved. A fork, or a product built on this code, has to use its own name and its
own logo and must not suggest that it is the original or endorsed by it. Forking, modifying and
redistributing the code under the MIT terms stays welcome. See [TRADEMARKS.md](TRADEMARKS.md).

**How to rename.** The name is spread over the tree; this is what was measured in the published tree
(2026-12-08):

| Where | What carries the name | Count (about) and search, run in `scribomate-nextjs/` |
|---|---|---|
| `public/locales/{de,en}/*.json` | the product name in UI and marketing texts, plus domain and contact address | 12 files, about 75 occurrences: `grep -rio scribomate public/locales` |
| `src/`, the plain word | page titles and metadata, JSON-LD, e-mail templates, comments, a few UI strings | 77 files, about 175: `grep -rw Scribomate src` |
| `src/`, the domain | the places listed under [Legal texts](#legal-texts-and-statements-are-placeholders) above | 21 files, about 36: `grep -r scribomate.ai src` |
| PWA manifest | `name` and `short_name` | 2 lines: `grep -i scribomate public/manifest.webmanifest` |
| Logo and brand images | `public/scribomate-mark*.svg` (3 files), `public/icons/` (7 files), `public/images/og-default.png`, the inline glyph in `src/components/layout/CustomNavigationHeader.tsx`, the screenshots under `docs/screenshots/` | replace or remove |
| `package.json` (root and app) | package names `scribomate` and `scribomate-nextjs` | 2 files |

Not everything that contains the string needs to change. These are internal names, not the trademark in
use, and changing them is optional:

- identifiers such as `ScribomateBookData`, `ScribomateBookStorageContext`, `scribomate-base-ai.usecase`
  (about 180 files in `src/`, about 470 occurrences: `grep -rE 'Scribomate[A-Z]|scribomate-base-ai' src`);
- storage and cache keys such as the IndexedDB name `scribomate-offline`, `scribomate-blobs-v1` and
  `scribomate-login-return-url` (renaming them resets the local state of existing installs);
- the local Supabase project id `scribomate-backend` in `scribomate-nextjs/supabase/config.toml`; the DB and
  security test suites and the commands in the developer docs expect it, so rename it everywhere or not at all;
- test files and fixtures (about 100 files: `grep -rli scribomate tests`).

The production domain, the contact address and the affiliate store host are covered in the list under
[Legal texts](#legal-texts-and-statements-are-placeholders). The legal pages, FAQ answers and privacy
statements are placeholders and must be written for your own service in any case.

## Contributing and security

This repository is a published snapshot of a private development repository. Issues are welcome and
read on a best-effort basis; fixes arrive with the next snapshot. Pull requests are not merged directly
(the next snapshot would overwrite them) - a change worth taking is re-applied upstream and credited to
its author. Forks are welcome. Details in [CONTRIBUTING.md](CONTRIBUTING.md#how-this-repository-works);
vulnerabilities via [SECURITY.md](SECURITY.md).

## License and author

The licence covers the code and the Mira card artwork; the name and logo are excluded, see
[Using this as a base](#using-this-as-a-base) and [TRADEMARKS.md](TRADEMARKS.md).

[MIT](LICENSE). Built by **Martin Loreck** - [github.com/loonylabs](https://github.com/loonylabs).
