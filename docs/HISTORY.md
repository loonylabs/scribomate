# Project history

Scribomate was built by one developer between June 2025 and December 2026. This page reconstructs the
timeline from the private repository's git history, which is not part of this public repository (it was
published as a fresh tree).

**How the numbers were measured:** `git log --format='%ad' --date=short` on the final product commit
(1 December 2026), commits grouped by author date, merge commits included. Two later commits that only
added the open-source export tooling are not counted.

| | |
|---|---:|
| Commits | 4,180 |
| of which merge commits | 404 |
| Days with at least one non-merge commit | 244 |
| First commit | 12 June 2025 |
| Last product commit | 1 December 2026 |

## Commits per month

```mermaid
xychart-beta
  title "Commits per month (author date, merges included)"
  x-axis ["Jun 25", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan 26", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  y-axis "Commits" 0 --> 750
  bar [16, 0, 0, 90, 119, 285, 540, 536, 652, 329, 676, 714, 40, 33, 115, 6, 19, 8, 2]
```

## Phases

| # | Phase | Dates | Commits | Merges |
|---|---|---|---:|---:|
| 0 | Prototype | 12–14 June 2025 | 16 | 0 |
| 1 | Expo and Express | 6 September – 10 December 2025 | 612 | 5 |
| 2 | Migration to Next.js | 11–31 December 2025 | 422 | 15 |
| 3 | Product breadth | January – March 2026 | 1,517 | 199 |
| 4 | Platform refactors and new modes | April – May 2026 | 1,390 | 184 |
| 5 | Launch readiness | June – August 2026 | 188 | 1 |
| 6 | Operation and hardening | September – November 2026 | 33 | 0 |
| 7 | Shutdown | December 2026 | 2 | 0 |

Phase boundaries are editorial (chosen from what the commits do); the counts per date range are measured.

### 0. Prototype (June 2025)

A three-day start under a different working name, renamed to Scribomate on the first day: a book
generator with a multilingual AI assistant built as separate pipelines. Then a pause of almost three
months.

### 1. Expo and Express (September to early December 2025)

The first real architecture: an Expo / React Native front end (Expo SDK 52) and an Express + TypeScript
back end on Supabase. Most of what later defined the product took shape here:

- the step-by-step **book creator** and a **chapter wizard** (beats, drafts, critique, polish), with the
  two-column wizard layout that survived every later rewrite;
- a first text-to-speech feature in the editor, already in place by September;
- Supabase authentication re-enabled, **quota enforcement**, tiers and a unified **credit system**
  (November);
- the **Whiteboard**, a conversational brainstorming mode, planned and started at the end of November;
- data-retention clean-up jobs for GDPR (December).

### 2. Migration to Next.js (December 2025)

On 11 December a migration plan was written with 247 tasks over an estimated 22 weeks. The same day the
Next.js 16 / React 19 project was scaffolded and the contexts, services, shared components and core
screens were ported. The API moved into Next.js route handlers by 18 December, and on 23 December the old
Expo front end and Express back end were archived. The rest of the month added the first E2E test
infrastructure (Playwright), terms acceptance at sign-up, Story Spark (a quick-story mode, later replaced
by Mira Cards), Lemon Squeezy for credit packs and a referral programme.

### 3. Product breadth (January to March 2026)

The busiest stretch by commits. Scribomate grew from a writing tool into a production studio:

- **Export Studio** as the single output hub, PDF export, image generation infrastructure and the
  illustration flow (character references, per-scene moments, multiple reference images);
- **story videos** rendered with Remotion (end of January);
- **user files in Google Drive** through a storage adapter (from 6 February);
- translations of chapters and titles, a guided product tour, book collections, deletion with a cascade
  preview;
- **multi-voice audiobooks**: dialogue parsing and per-character voice casting (from 24 February);
- public channels and a small CMS for the marketing site (March), the first database-level enforcement
  of EU-only models, backups, and the security tests moved from Playwright to Vitest.

### 4. Platform refactors and new modes (April and May 2026)

Two months that changed the platform underneath while adding the product's two most distinctive modes:

- **Character data model** consolidated into one world-global record with book- and variant-level
  overrides (April);
- **Storage refactor**: user media fetched by the browser directly from Google Drive, the server proxy
  made server-only ([case study 4](case-studies/04-media-without-the-middleman.md));
- audio mastering as a post-processing step;
- **the job system**: every AI call moved to fire-and-forget jobs with credit reservation, Realtime
  status and resume after reload, followed by the fix for reservation drift
  ([case study 3](case-studies/03-credit-reservation-drift.md));
- route groups for marketing and app pages with locale-prefixed URLs and server components for the
  landing page (early May);
- models selected by tier from the database instead of by name in code;
- **Adventure Mode** (experimental) from 11 May, including the IDOR fix before its merge
  ([case study 1](case-studies/01-ownership-gate.md)) and the decision that the model only narrates
  ([case study 5](case-studies/05-the-model-narrates-the-engine-decides.md));
- the **audiobook player**, the **offline PWA** (25 May) and **Mira Cards**, which replaced Story Spark
  (26 May);
- an **EU-resident model mix** with an AWS Bedrock provider, and the LLM evaluation harness (end of
  May).

### 5. Launch readiness (June to August 2026)

Fewer commits, different work. Payments gained refunds; the build moved to Railway's newer builder;
in-memory caches got bounds and an observability endpoint. From the end of July the focus was consumer
law and its paper trail: withdrawal and refund flows, consent to changed terms, order confirmations with
delivery tracking, and complete data export and deletion. The test suite was put through the same
scrutiny ([case study 6](case-studies/06-green-for-the-wrong-reason.md)): suites that never loaded, tests
that could not fail and a security suite that ran logged out were all found and fixed in this phase.
Sign-up was opened to the public at the beginning of August, and the platform went live with version
1.1.0 at the end of August. No external user ever signed up: every account in production belonged to the
developer.

### 6. Operation and hardening (September to November 2026)

A quiet phase with a few significant changes: order confirmations retried by a cron job instead of failing
once; the **privilege lockdown** after a self-audit, before any external user had signed up
([case study 2](case-studies/02-browser-privilege-allowlist.md)); a model refresh (Gemini 3.8 Flash for
the premium tier, Gemini 3.1 Flash Image in the EU, two text tiers instead of three); and in November the
move of single-voice narration to Gemini 3.8 Flash-Lite TTS in the EU, the last user-facing model that
had run outside the EU.

### 7. Shutdown (December 2026)

The last product commit, on 1 December 2026, is version 1.6.2. The service was then discontinued and the
code prepared for publication: secrets and private material removed, legal texts replaced by placeholders,
and this documentation written.
