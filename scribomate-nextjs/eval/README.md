# Scribomate LLM Eval Harness

A dedicated, ongoing benchmark that delivers, per use case, an **absolute, historically comparable quality score (0–10) next to real costs** — "which model was how good when, at what price". It measures what is product-critical (**German story prose + plot logic**), not GPQA/MMLU.

Model data: `docs/LLM-MODEL-MATRIX.md`.
As of: **2026-05-30** — **n=3 runs completed** for 5 models (Gemini trio, Kimi K2.5, o4-mini). Since then the harness is **resumable** (incremental append + resume skip, see below). GLM-5.1 stays at n=1 (Inceptron quota — separate batch pending).

## Principle

- **3 use cases, rated in isolation:** Brainstorming (AI×AI loop) · Concept (`generate-whiteboard-story-concept`) · Sections (`generate-whiteboard-story-section`). Concept/Section use **frozen golden inputs** (same starting point for all models = fair comparison).
- **Two separate phases** (`run.ts`): **GENERATE** produces texts → `outputs/generations.jsonl`; **JUDGE** grades them → `results/eval-history.jsonl`. → **`EVAL_JUDGE_ONLY=1` re-grades stored texts WITHOUT regenerating** (iterate judge prompts for free), **`EVAL_GENERATE_ONLY=1` generates without grading**.
- **Resumable (since 2026-05-30):** both phases write **incrementally** (per call) and **skip already finished `genId`s** on re-run. A timeout/abort therefore does not eat paid work; the same command continues and pays only for the rest. The 30/45-min limit of the vitest wrapper has become uncritical as a result. `genId = uc:model:seg:sample:seed` — the **seed index is a mandatory part** (before, several brainstorm seeds collided on one key → 2/3 were discarded during dedup).
- **Rating (judge v2):** absolute grades **0–10** per dimension, **own prompt per use case** (role + what is rated + scale anchors). The **segment yardstick is reused from the REAL generator prompts** (`concept-age-guidance.ts` + `critique.prompts.ts`) → the judge measures against the same yardstick. Judge = **Gemini 3.5 Flash** (native Vertex). Stores `rationale` (justification) per rating.
- **Grammar:** LanguageTool (Docker) → objective errors per 1000 words, **for sections only** (prose).
- **Routing (native where possible, Requesty only as a fallback because of the service markup):** Gemini → Vertex · Kimi → Bedrock · o4-mini → **Azure** (own deployment) · GLM → Requesty.
- **Reasoning:** `reasoning_effort='none'` **only sent to reasoning models** (non-reasoning ones like gpt-4.1 reject the param via Azure with HTTP 500). The o-series cannot do a real `none` → runs on default.

## Status (what is in place)

| Part | State |
|---|---|
| Provider wiring Requesty + Azure (`scribomate-base-ai.usecase.ts`, `model-config.types.ts`) | ✅ `tsc` green, `test:changed` 845 green |
| Harness code (`config/types/judge/langtool/run/report`) | ✅ `tsc` green |
| Seeds (`seeds/<segment>.json`) | ✅ 5 segments, 3 seeds each |
| Golden inputs (`golden/<segment>.json`) | ✅ 5, self-generated (native Gemini 3.0 Flash) |
| cfg_models rows (Requesty 7 + Azure o4-mini) | ✅ loaded locally (`cfg-models-seed.sql` + o4-mini) |
| Env: Requesty key + Azure endpoint/key | ✅ in `.env.local` (Requesty key as well as Azure endpoint and key, separate entries per access) |
| LanguageTool | ✅ Docker container `eval-languagetool` :8010 running |
| Runner plumbing (vitest wrapper) | ✅ `tests/integration/llm-routes/eval-run.live.test.ts` (resolves `@/` + loads `.env.local`) |
| **n=3 run + leaderboard** | ✅ Gemini trio + Kimi K2.5 + o4-mini + gpt-5-mini (native Azure) + flash-lite reasoning A/B (low vs. medium), judge v2, `results/leaderboard.md` |

## Current leaderboard state (v2, **n=3** — reliable)

Reliable: 6 models fresh @ n=3 (Brainstorming **45**/model = 3 seeds × 3 samples × 5 segments, Concept/Sections **15**/model = 3 samples × 5 segments). flash-lite@low is n=90/30 (former "none" baseline + explicit-low merged, see below). GLM-5.1 is still on the old n=1 (italic) — not directly comparable.

- **Concept:** **Kimi K2.5 (8.32)** clearly ahead · gpt-5-mini (7.33) · Gemini 3.0 (7.03) ≈ 3.5 (6.97) ≈ 3.1-lite (6.96) · o4-mini (6.08) last. *(glm-5.1 8.50 only n=1)*
- **Sections:** **Kimi (8.00)** ≈ 3.0 (7.98) ≈ **3.1-lite (7.91)** at the top · gpt-5-mini (7.67) · 3.5 (7.48) · o4-mini (7.02). Grammar: 3.1-lite cleanest (19.5/1k), o4-mini/Kimi ~24–25. *(glm-4.7 8.00 ⛔)*
- **Brainstorming:** **3.5 (7.88)** ≈ 3.0 (7.85) · Kimi (7.52) · gpt-5-mini (7.14) · 3.1-lite (6.86) · o4-mini (6.47).
- **Q/€ king throughout:** **Gemini 3.1 Flash Lite** (level at the top of sections AND by far the cheapest). **gpt-5-mini & o4-mini:** reasoning-verbose → expensive per Q/€ despite medium quality.

**vs. n=1:** Rankings confirmed, but brainstorming values shifted considerably in places (Kimi 6.75 → 7.52) — shows how noisy n=1 was. Gaps < ~0.3 remain within the noise, but are now averaged over 15–90 samples.

### A/B: reasoning level for gemini-3.1-flash-lite (none / low / medium)

Three levels, same slug, own id/genId. **Gemini-3 specific:** `reasoningEffort='none'` maps to `thinkingLevel:MINIMAL` (Gemini 3 cannot switch thinking off hard, `mapReasoningEffortToThinkingLevel`) — flash-lite in fact produces **0 reasoning tokens** then, so effectively "off". The `low` row = **n=90/30/30** (former "none" baseline, which itself ran on `low` via the use-case default [`defaultReasoningEffort:'low'`], + explicit-low merged; evidenced by ~identical Rsn-Tok).

| Level | thinkingLevel | brainstorming | concept | sections | Ø Rsn-Tok | n |
|---|---|---|---|---|---|---|
| none | MINIMAL | 6.53 | 6.83 | 7.78 | **0** | 45/15/15 |
| **low** | LOW | **6.86** | **6.96** | **7.91** | ~200–590 | 90/30/30 |
| medium | MEDIUM | 6.61 | 6.85 | 7.55 | ~635–940 | 45/15/15 |

**Finding (flash-lite): inverted U → `low` is the sweet spot.** Some reasoning *helps* (none→low raises **all three** use cases), but *more* (low→medium) hurts again. This **confirms the production default `low`** for the small model: `none` is (minimally) too little, `medium` too much AND more expensive. Costs: `none` cheapest (0 rsn), `low` minimally more expensive at the best quality, `medium` most expensive. (The previous statement "more reasoning hurts" held only because the then "none" column was in fact `low`.)

#### Cross-check gemini-3.5-flash (none vs. low, n=45/15/14 each)

| Level | thinkingLevel | brainstorming | concept | sections | Ø Rsn-Tok | Ø cost $ (sections) |
|---|---|---|---|---|---|---|
| **none** | MINIMAL | 7.81 | **7.23** | **7.75** | **0** | **0.00944** |
| low | LOW | **7.88** | 6.97 | 7.48 | ~815–1809 | 0.02551 |

**Finding (3.5-flash): exactly the opposite — `none` is equally good or BETTER, at ~half the cost.** The large model does not need the reasoning for creative prose (concept/sections even better WITHOUT), and its reasoning is expensive ($9/M × up to 1809 tok). Q/€ sections: none **821** vs. low 293 (2.8×).

**Cross-model takeaway: the optimal reasoning level depends on model size.** The small model (flash-lite) profits from some reasoning (`low` sweet spot); the large one (3.5-flash) does not — there `none` is qualitatively equal/better and significantly cheaper. (sections-none n=14: 1 young-adult section got stuck at the judge on "No candidates returned" — presumably a safety filter; the generation exists, filtered out by the report.)

⚠️ **Reasoning state per provider:**
- **Gemini Flash (named `…-low`: 3.5-low / 3.0-low / 3.1-lite-low):** ran on `low` (use-case default, reported separately) → the `-low` suffix makes this explicit. flash-lite + 3.5-flash additionally have `-none` (MINIMAL, 0 rsn) as an A/B level (flash-lite also `-med`); **3.0** was not measured at other levels. (gemini-3.5-flash is also the judge — runs at `none`/MINIMAL, but this affects only judge calls, not the candidate records.)
- **o4-mini / gpt-5-mini (Azure):** The harness sends `none`, but Azure omits `none` → **provider default reasoning** (not off).
- **Kimi / GLM (Bedrock/Inceptron/Requesty):** reason non-switchably, **folded** into `outputTokens` (`↳out`) → share not measurable (≠ 0!).

⚠️ **Remaining caveats:** All graded by Gemini (self-bias possible → Claude second judge unverified). Concept/Sections share **one** golden input per segment → samples average only temperature noise, not scenario variance (unlike brainstorming with 3 real seeds).

## Open items

1. **GLM-5.1 @ n=3 pending** — skipped this round because of the Inceptron quota (~100 calls/day → 401); stays on the old **n=1**. Catch up on fresh quota in a **separate batch** (`EVAL_ONLY=glm-5.1`). Price (`priceIn/Out`) still `null` → no Q/€; enter Inceptron card prices in `config.ts`.
2. **GLM-5** (`zai/GLM-5`, requesty) has never run — smoke it once before n=3 and check Ø-Out-Tok; if reasoning-heavy (>~3k tok) like glm-4.7, set `excludedReason`.
3. **GPT (azure/gpt-4.1) via Requesty** = HTTP 500 on a large prompt → not in the run. o4-mini runs natively on Azure instead ✅.
4. **MiniMax M2.7 + Llama 4 Maverick** = HTTP 404 (not enabled in the Requesty org panel, `verifySlug`) → approve or strike.
5. **Claude second judge** (`anthropic/claude-haiku-4.5`) slug unverified → so far `EVAL_PRIMARY_JUDGE_ONLY=1` (Gemini grades all). Verify for freedom from self-bias.
6. **Brainstorm AI×AI** is simplified self-play (`// APPROXIMATION` in `run.ts`) — the judge exposed "meta talk instead of ideas". Use the real pipeline driver.
7. **Concept/Sections only 1 golden per segment** — the 3 samples average only temperature noise. For scenario variance, generate several golden inputs per segment.
8. **Reasoning gate in the harness** — `reasoningEffort` is only sent for `reasoning:true` candidates; `reasoning:false` inherits the prod default (`low`). Proven workaround: an explicit candidate with `reasoning:true` + `reasoningEffort:'none'` forces sending (see `gemini-3.1-flash-lite-none` → MINIMAL, 0 rsn). For clean level comparisons of other models, proceed the same way instead of trusting the implicit default.

**New/Fixed (2026-05-30/31):** `genId` seed collision (brainstorm seeds shared one key → 2/3 discarded) · missing resume/increment persistence (a timeout ate paid work) · GLM-4.7 concept timeout obsolete (⛔) · **gpt-5-mini** wired natively on Azure (deployment `gpt-5-mini`, DataZoneStandard EU; slug = deployment name → no env collision with o4-mini; cfg_models row local) · **per-candidate `reasoningEffort`** (for the `-med` A/B row) · leaderboard: **🧠/🧠⁺ markers + `Ø Rsn-Tok` column** (reasoning vs. output visible) · **flash-lite "none"+"low" merged** after a methodology correction (were the same `low` setting).

## Commands

```bash
# Start LanguageTool (once):
docker run -d --name eval-languagetool -p 8010:8010 erikvl87/languagetool   # or docker start eval-languagetool

# cfg_models rows (idempotent):
docker exec -i supabase_db_scribomate-backend psql -U postgres -d postgres < eval/cfg-models-seed.sql

# Provider smoke (without use case):   node eval/smoke.mjs "<slug>" [maxTokens] [reason]
# Azure smoke (native):                node eval/azure-smoke.mjs [deployment]

# Generate golden inputs (native Gemini, GOOGLE creds needed):
EVAL_LLM=true GOLDEN_SEGMENTS=kids-young GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
  GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
  npx vitest run --config vitest.integration-llm.config.ts \
  tests/integration/llm-routes/eval-make-golden.live.test.ts

# Reliable n=3 run — ALWAYS ONE model per batch (resume makes the 45-min limit uncritical).
# Knobs: EVAL_ONLY, EVAL_SAMPLES, EVAL_SEEDS_LIMIT, EVAL_TURNS, EVAL_PRIMARY_JUDGE_ONLY, EVAL_GENERATE_ONLY.
EVAL_LLM=true EVAL_PRIMARY_JUDGE_ONLY=1 \
  EVAL_ONLY=gemini-3.5-flash \
  EVAL_SAMPLES=3 EVAL_SEEDS_LIMIT=3 EVAL_TURNS=2 \
  GOOGLE_CLOUD_PROJECT=<your-gcp-project> GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
  npx vitest run --config vitest.integration-llm.config.ts \
  tests/integration/llm-routes/eval-run.live.test.ts
# → on timeout/abort run the same command again: resume skips what is finished, pays only for the rest.

# ONLY re-grade (stored texts, no generation — iterate judge prompts). Resume skip applies,
# i.e. for a COMPLETE re-judge bump JUDGE_VERSION in config.ts:
EVAL_LLM=true EVAL_JUDGE_ONLY=1 EVAL_PRIMARY_JUDGE_ONLY=1 GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
  GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
  npx vitest run --config vitest.integration-llm.config.ts \
  tests/integration/llm-routes/eval-run.live.test.ts

# ONLY generate (without judge): EVAL_GENERATE_ONLY=1 (otherwise as above). Judge-only later, separately.

# Re-render the leaderboard (without LLM):
EVAL_RUN=1 npx tsx eval/report.ts
```

## Files

- `config.ts` — candidates (provider/slug/price/reasoning), segments, versions (v2), knob defaults, judge.
- `types.ts` — rubrics (0–10, per use case + definitions), scale anchors, `Generation` + `EvalRecord`.
- `judge.ts` — per-use-case prompts, segment yardstick from generator guidance, 0–10, rationale.
- `langtool.ts` — LanguageTool client. `run.ts` — orchestrator (generate/judge/judge-only). `report.ts` — leaderboard (genId-deduplicated, current rubric version only).
- `smoke.mjs` / `azure-smoke.mjs` — manual connectivity checks. `cfg-models-seed.sql` — Requesty candidate rows.
- `seeds/`, `golden/`, `outputs/generations.jsonl`, `results/{eval-history.jsonl,leaderboard.md}`.
- Tests/wrappers: `tests/integration/llm-routes/eval-{run,make-golden,pipeline}.live.test.ts`.

## Next steps (proposal)

1. ✅ **Done:** reliable n=3 run for Gemini trio + Kimi K2.5 + o4-mini.
2. **GLM-5.1 @ n=3** on fresh Inceptron quota (separate batch) + card prices in `config.ts` → real Q/€.
3. **Smoke GLM-5**, then include/exclude (see open items #2).
4. Verify the Claude second judge slug → grade free of self-bias.
5. Real brainstorm AI×AI driver instead of the approximation; possibly more golden inputs per segment (scenario variance for Concept/Sections).
6. Approve-or-strike MiniMax/Llama (operator's decision).
7. Optional: human calibration (~15 outputs) against the judge.
