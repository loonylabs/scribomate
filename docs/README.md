# Documentation

Everything written about Scribomate that ships with this repository. The project was German-first, so
the developer docs inside the app folder are a mix of English and German; each entry carries a language
marker (**EN**, **DE**, or **EN/DE** for mixed documents).

Start with [Architecture](ARCHITECTURE.md) for the system as a whole, then pick a case study.

## Engineering docs (this folder)

| Document | What it covers | Lang |
|---|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Components, request path, the AI job system, provider layer, Google Drive storage, offline PWA, i18n routing, data model, security model, EU residency, testing strategy, known gaps | EN |
| [HISTORY.md](HISTORY.md) | Timeline from the first commit to the shutdown, with measured commit counts per phase | EN |

## Case studies

Short write-ups of real problems, each in the same format (context, problem, investigation, fix, the
guard that keeps it fixed, lesson) and each pointing at the code and tests that back it.

| # | Case study | In one line |
|---|---|---|
| 1 | [A service-role read without an owner check](case-studies/01-ownership-gate.md) | Two routes read other users' books past RLS; fixed with one ownership helper, a gate in the job orchestrators and an audit script that lists every unchecked call site. |
| 2 | [RLS was on everywhere, and a browser could still mint credits](case-studies/02-browser-privilege-allowlist.md) | Definer functions, column-level updates and permissive policies reachable with the public key; closed by fail-closed migrations and an allowlist that a static and a live test both enforce. |
| 3 | [The estimate and the spender resolved models differently](case-studies/03-credit-reservation-drift.md) | Pipelines ran out of reserved credits mid-run; fixed with one model resolver, a property test over every override permutation and a logged top-up safety net. |
| 4 | [Media without the middleman](case-studies/04-media-without-the-middleman.md) | Every image, audio and video byte passed through the app server; now the browser reads from the user's Google Drive directly and the proxy is server-only. |
| 5 | [Adventure Mode (experimental): the model narrates, the engine decides](case-studies/05-the-model-narrates-the-engine-decides.md) | The model could change game state and finish an adventure in ninety seconds; its output schema was cut to narration, and dice, rules and state stayed in code. |
| 6 | [Tests that were green for the wrong reason](case-studies/06-green-for-the-wrong-reason.md) | A security suite that ran logged out, a test that needed the author's `.env.local`, and a test runner that reported unloaded suites as passing. |

## Developer docs (`scribomate-nextjs/docs/`)

Written while the product was being built, for the people building it. Some describe a state that later
changed; [Architecture, section 14](ARCHITECTURE.md#14-known-gaps-in-the-final-state) lists the drift that
is known.

**Architecture and data**

| Document | Topic | Lang |
|---|---|---|
| [architecture/llm-jobs.md](../scribomate-nextjs/docs/architecture/llm-jobs.md) | Job tables, orchestrators, `/initiate` routes, idempotency, frontend patterns, resume after reload | EN |
| [architecture/credit-reservation-flow.md](../scribomate-nextjs/docs/architecture/credit-reservation-flow.md) | Reserve, commit, refund, worst-case formula, top-up safety net | EN |
| [STORAGE-ARCHITECTURE.md](../scribomate-nextjs/docs/STORAGE-ARCHITECTURE.md) | Google Drive adapter, media references, internal proxy, cache policies | EN |
| [CHARACTER-DATA-MODEL.md](../scribomate-nextjs/docs/CHARACTER-DATA-MODEL.md) | World-global characters with book- and variant-level overrides | EN |
| [PWA.md](../scribomate-nextjs/docs/PWA.md) | Service worker, offline reading and listening, how to test a production build | EN |

**Audio**

| Document | Topic | Lang |
|---|---|---|
| [TTS-ARCHITECTURE.md](../scribomate-nextjs/docs/TTS-ARCHITECTURE.md) | Single-voice and multi-voice pipelines, regions, voice casting, style prompts | EN |
| [TTS-VOICE-PERSONAS.md](../scribomate-nextjs/docs/TTS-VOICE-PERSONAS.md) | Voice library for multi-voice casting: gender, age, timbre | EN |

**Frontend**

| Document | Topic | Lang |
|---|---|---|
| [WIZARD-ARCHITECTURE.md](../scribomate-nextjs/docs/WIZARD-ARCHITECTURE.md) | Two-column wizard layout, step configuration, auto-folding sidepanel | EN |
| [MOBILE-LAYOUT.md](../scribomate-nextjs/docs/MOBILE-LAYOUT.md) | The single `lg` breakpoint, sidepanel collapse, master-detail navigation | EN |
| [design-tokens.md](../scribomate-nextjs/docs/design-tokens.md) | The semantic design-token system | EN |
| [DESIGN_TOKENS_GUIDE.md](../scribomate-nextjs/docs/DESIGN_TOKENS_GUIDE.md) | Developer guide to using the tokens | EN |
| [DESIGN_TOKEN_MIGRATION_PLAN.md](../scribomate-nextjs/docs/DESIGN_TOKEN_MIGRATION_PLAN.md) | The completed migration to tokens (January 2026) | EN |
| [mockups/button-color-variants.html](../scribomate-nextjs/docs/mockups/button-color-variants.html) | HTML mockup of the button colour variants | DE |

**Internationalisation**

| Document | Topic | Lang |
|---|---|---|
| [i18n-known-issues.md](../scribomate-nextjs/docs/i18n-known-issues.md) | Known quirks of the locale routing (hydration flash on some pages) | EN |
| [email-localization.md](../scribomate-nextjs/docs/email-localization.md) | Localised authentication e-mails | EN |

**Development and testing**

| Document | Topic | Lang |
|---|---|---|
| [LOCAL-DEVELOPMENT.md](../scribomate-nextjs/docs/LOCAL-DEVELOPMENT.md) | Local Supabase in Docker, environment files, migrations; partly specific to the original hosting | EN |
| [TESTING.md](../scribomate-nextjs/docs/TESTING.md) | Test layers and commands (its test counts date from December 2025) | EN |
| [E2E-TESTING.md](../scribomate-nextjs/docs/E2E-TESTING.md) | Playwright setup and conventions | EN |
| [analysis/integration-tests-live-mode-fix.md](../scribomate-nextjs/docs/analysis/integration-tests-live-mode-fix.md) | Why live integration tests failed on module resolution, and the options | EN |

## Elsewhere in the repository

| Document | Topic | Lang |
|---|---|---|
| [README.md](../README.md) | Product overview, architecture summary, running it locally | EN |
| [scribomate-nextjs/README.md](../scribomate-nextjs/README.md) | Developer guide: layout, npm scripts, test strategy, conventions | EN |
| [tests/security/OVERVIEW.md](../scribomate-nextjs/tests/security/OVERVIEW.md) | Every API-level security test by file | EN |
| [tests/e2e/security/OVERVIEW.md](../scribomate-nextjs/tests/e2e/security/OVERVIEW.md) | Browser-level security tests | EN |
| [tests/integration/llm-routes/README.md](../scribomate-nextjs/tests/integration/llm-routes/README.md) | Live tests of the job lifecycle against real models | EN |
| [eval/README.md](../scribomate-nextjs/eval/README.md) | The LLM evaluation harness | EN |
