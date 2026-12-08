# 1. A service-role read without an owner check

| | |
|---|---|
| **Area** | API authorization, Supabase service role |
| **When** | May 2026, found by a security review of the Adventure Mode branch and fixed before that branch was merged |
| **Code** | [`src/lib/api/book-access.ts`](../../scribomate-nextjs/src/lib/api/book-access.ts), [`LLMJobOrchestrator.ts`](../../scribomate-nextjs/src/lib/services/jobs/LLMJobOrchestrator.ts), [`PipelineJobOrchestrator.ts`](../../scribomate-nextjs/src/lib/services/jobs/PipelineJobOrchestrator.ts), [`extractBookId.ts`](../../scribomate-nextjs/src/lib/services/jobs/extractBookId.ts), [`scripts/audit-service-role-routes.ts`](../../scribomate-nextjs/scripts/audit-service-role-routes.ts) |
| **Tests** | [`tests/api/adventure/prep-initiate.test.ts`](../../scribomate-nextjs/tests/api/adventure/prep-initiate.test.ts), [`build-initiate.test.ts`](../../scribomate-nextjs/tests/api/adventure/build-initiate.test.ts), [`llm-ownership-gate.test.ts`](../../scribomate-nextjs/tests/unit/jobs/orchestrators/llm-ownership-gate.test.ts), [`pipeline-ownership-gate.test.ts`](../../scribomate-nextjs/tests/unit/jobs/orchestrators/pipeline-ownership-gate.test.ts), [`audit-service-role-routes.test.ts`](../../scribomate-nextjs/tests/unit/scripts/audit-service-role-routes.test.ts) |

## Context

Most route handlers talk to Postgres with a client bound to the user's session, so row-level security
decides what they see. Job workers cannot do that: they run after the HTTP response, without a session,
and use `createJobServiceClient()`, a service-role client that bypasses RLS. The documented rule was
that the service client belongs in workers only.

A second detail matters: the read policy on `cnt_books` lets anyone read a book flagged `is_public`
(books shown on public channel pages). So even a session-bound read of a book is not proof that the
caller owns it.

## Problem

Two new Adventure Mode routes, `/api/adventure/prep/initiate` and `/api/adventure/build/initiate`, read
`cnt_books.book_data` with the service-role client and no owner filter:

- **prep** returned its cached result on a cache hit, which included the adventure preparation data of
  whatever book ID the caller sent;
- **build** answered a book below the minimum age with a 422 that named the book's target age group, an
  oracle for probing other people's books.

Any signed-in user who knew or guessed a book ID could use either. A security review of the feature
branch rated both high severity. The history shows the routes never existed on `master` before the
branch was merged with the fix included.

## Investigation

The two routes were symptoms. The rule "service client only in workers" existed in prose and nowhere
else, so the useful question was how many route handlers already broke it without anyone noticing.

That question became a script: walk every `src/app/api/**/route.ts`, find each `createJobServiceClient()`
call and look for one of three ownership patterns nearby: a preceding `requireBookAccess(...)`, a
following `.eq('user_id', ...)` filter, or an explicit `row.user_id !== user.id` comparison. On the day it
was written it reported 263 route files, 13 verified call sites and 31 unverified ones. All unverified
sites were outside the Adventure routes, and most of them sit behind the job orchestrators, which made
those orchestrators the place to put a general fix.

## Fix

Four layers, each in its own commit:

1. **One helper.** `requireBookAccess(client, userId, bookId)` loads the book and compares
   `row.user_id === userId` explicitly, so it gives the same answer for a session-bound and a
   service-role client. It deliberately ignores the public flag (public reads have their own path) and
   returns a ready 404 (missing or database error, no internals) or 403 (someone else's book).
2. **The two routes** switched to a session-bound client plus `requireBookAccess`. The 403 now fires
   before the age check, so the age group of a foreign book cannot leak.
3. **Gates in the orchestrators.** `LLMJobOrchestrator` and `PipelineJobOrchestrator` call
   `requireBookAccess` whenever the request input carries a book ID, before any route-specific
   pre-validation runs. Every `/initiate` route built with the route factory, and every pipeline, got
   the check without touching the route.
4. **The audit script** became npm scripts: `audit:auth` (report), `audit:auth:strict` (exit 1 on any
   unverified site) and `audit:auth:adventure` (strict, scoped to the Adventure routes).

## Guard that keeps it fixed

- API tests for both routes cover 401, 403, 404, 422 and the cache hit; the 403 case asserts that no age
  group appears in the response.
- Two structural tests read the orchestrator sources and fail if the ownership gate is removed or moved
  behind the pre-validation hook.
- The analyzer inside the audit script is a pure function with its own unit tests.
- The orchestrator gate depends on finding the book ID. It goes through one helper, `extractBookId`,
  which accepts the canonical top-level `bookId` and one legacy nested shape. An earlier refactor that
  read only the top-level field had silently written `NULL` book IDs into usage records for about eleven
  days; [`bookid-extraction-regression.test.ts`](../../scribomate-nextjs/tests/unit/jobs/orchestrators/bookid-extraction-regression.test.ts)
  now fails if anyone reintroduces an inline `(input as { bookId? }).bookId` read.

**What the guards do not cover.** The audit is a pattern match within line windows, not a proof; a
check written in another style shows up as unverified, and a filter on the wrong column would pass.
The 31 non-Adventure sites were left as a documented backlog behind the orchestrator gates, so the strict
mode was used per scope rather than repository-wide; their final count was not re-measured for this
write-up. And an input that carries its book ID under any other key skips the orchestrator gate without a
sound, which is why the convention says `bookId` is always declared top-level in the request schema.

## Lesson

"RLS is on" does not answer "may this caller read this row?" once a client bypasses RLS or a policy has a
public branch. Make the ownership check a function with exactly one implementation, call it where the
data enters (here: the orchestrators every AI route passes through), and write the tool that lists every
call site that skips it. A rule that only exists in a document is a rule nobody can count violations of.
