/**
 * Scribomate LLM eval harness — central configuration.
 *
 * Encodes the decisions fixed in the plan (see eval/README.md).
 * Pure data/knobs, no runtime logic — read by the runner/judge/report.
 *
 * Run prerequisites (env, NOT in this file):
 *   EVAL_LLM=true                      gate (like the live-LLM suite)
 *   REQUESTY_API_KEY=…                 EU aggregator key (all candidates)
 *   LANGUAGETOOL_URL=http://localhost:8010/v2/check   local LT server
 */

import { BookType } from '@/shared/config/book-types.config';

// ============================================================================
// Versioning — critical for historical comparability.
// Bump the version on EVERY change to rubric / test set / judge,
// otherwise old scores are no longer comparable with new ones.
// ============================================================================
export const JUDGE_VERSION = 'judge-v2';   // v2: per-use-case prompts + 0–10 + segment yardstick
export const RUBRIC_VERSION = 'rubric-v2'; // v2: 0–10 scale, dimensions with definitions
export const TESTSET_VERSION = 'testset-v1';

// ============================================================================
// Judge — neutral third-party model, NEVER a candidate (self-preference bias).
// For Gemini candidates the secondary judge (Claude) applies, so Gemini
// does not grade itself.
// ============================================================================
// Gemini 3.5 Flash is NOT on Requesty → the judge runs over the native
// Vertex path (present in production). Secondary judge (Claude) via Requesty,
// only for Gemini candidates (self-bias).
export const JUDGE = {
  primary: { provider: 'vertex' as const, model: 'gemini-3.5-flash', label: 'gemini-3.5-flash' },
  secondaryForGemini: { provider: 'requesty' as const, model: 'anthropic/claude-haiku-4.5', label: 'claude-haiku-4.5' },
} as const;

// ============================================================================
// Maturity segments (stratification). One model per tier → weighted
// overall score + segment breakdown. `ageTarget` + bookType flow into the
// judge prompt ("age appropriateness against THIS target").
// ============================================================================
export interface EvalSegment {
  id: string;
  label: string;
  bookType: BookType;
  ageTarget: string;
}

export const SEGMENTS: EvalSegment[] = [
  { id: 'kids-young', label: 'Kinderbuch jung', bookType: BookType.ChildrensBook, ageTarget: '3-6' },
  { id: 'kids-mid', label: 'Kinderbuch mittel', bookType: BookType.ChildrensBook, ageTarget: '7-9' },
  { id: 'kids-older', label: 'Kinderbuch älter', bookType: BookType.ChildrensBook, ageTarget: '10-13' },
  { id: 'young-adult', label: 'Jugendbuch', bookType: BookType.YoungAdult, ageTarget: '12-18' },
  { id: 'novel', label: 'Roman', bookType: BookType.Novel, ageTarget: '18+' },
];

// ============================================================================
// Candidates (v1, product shortlist). `slug` = Requesty model slug — VERIFY
// against the Requesty catalog in phase 0 (entries marked ⚠️ are uncertain).
// `reasoning` controls whether reasoning_effort is set (production config:
// the story use cases push NO reasoning → here only a capability flag).
// `priceIn/Out` = USD per 1M tokens (provider list prices at the time of the run;
// TBD = still to fill in). Costs are computed in the harness from real token counts ×
// these prices (decoupled from cfg_models pricing).
// ============================================================================
export interface EvalCandidate {
  id: string;
  /** Provider path: 'vertex'/'bedrock'/'azure'/'inceptron' (native, no markup) or 'requesty' (EU aggregator fallback). */
  provider: 'vertex' | 'requesty' | 'bedrock' | 'azure' | 'inceptron';
  /** Model name: native Vertex ID or Requesty slug (provider/model[@region]). */
  slug: string;
  reasoning: boolean;
  /**
   * Per-candidate override of the reasoning level (otherwise EVAL_REASONING_EFFORT='none' applies).
   * Only effective with reasoning:true. Allows A/B rows for the same model at
   * different reasoning budgets (e.g. flash-lite none/low/medium → cost vs. quality).
   */
  reasoningEffort?: 'none' | 'low' | 'medium';
  /**
   * true = the model works ONLY with reasoning (cannot answer sensibly
   * without it) — e.g. GLM-5.1 (empty content with 'none') or Kimi K2.6 (always
   * reasons, 'none' has no effect). Marked in the leaderboard: explains higher cost,
   * since reasoning tokens are unavoidable and count at the output price.
   */
  reasoningRequired?: boolean;
  priceIn: number | null;
  priceOut: number | null;
  /** Incumbent baseline: current production model (comparison anchor). */
  incumbent?: boolean;
  /** true = slug availability not yet confirmed (phase 0). */
  verifySlug?: boolean;
  /**
   * Set = excluded from default runs (still forceable via EVAL_ONLY)
   * and marked as excluded in the leaderboard. For models we do NOT pursue
   * for product/cost reasons — mainly reasoning-only + token-heavy
   * (reasoning verbosity blows up the cost, even at a cheap token price).
   */
  excludedReason?: string;
  note?: string;
}

// LIVE-verified 2026-05-29 against the real Requesty org catalog (smoke tests).
// Slug pattern: `provider/model[@region]`. Gemini stays NATIVE via Vertex
// (native path preferred: the aggregator adds a service markup on credit top-up → fallback only).
// Requesty prices here = WITH markup (actual billing on the path used);
// native Vertex prices (Gemini) without markup. ✅ = smoke 200, ⚠️ = approval needed.
export const CANDIDATES: EvalCandidate[] = [
  // Gemini family → NATIVE Vertex path (no Requesty markup, = production path)
  // -low: ran at reasoning=low (use-case default; reasoning:false sends nothing → default applies).
  // Slug stays 'gemini-3.5-flash' (= also the judge model, but independent: the judge references the slug, not the id).
  { id: 'gemini-3.5-flash-low', provider: 'vertex', slug: 'gemini-3.5-flash', reasoning: true, reasoningEffort: 'low', priceIn: 1.5, priceOut: 9.0, note: 'reasoning=low (Prod-Default)' },
  // A/B counterpart to -low: real none (Gemini → thinkingLevel MINIMAL, effectively ~0 rsn). reasoning:true forces sending it.
  { id: 'gemini-3.5-flash-none', provider: 'vertex', slug: 'gemini-3.5-flash', reasoning: true, reasoningEffort: 'none', priceIn: 1.5, priceOut: 9.0, note: 'A/B reasoning=none (Gemini → MINIMAL, ~0 rsn) vs -low' },
  // flash-lite @ reasoning=LOW. Note: the other reasoning:false Gemini models (3.5/3.0) also run at LOW via
  // the same use-case default (whiteboard-chat / generate-whiteboard-story-{concept,section} =
  // defaultReasoningEffort:'low') — but keep their bare name (no A/B sibling).
  // n=90/30/30: former "none" baseline (actually ran at low) + explicit-low merged.
  { id: 'gemini-3.1-flash-lite-low', provider: 'vertex', slug: 'gemini-3.1-flash-lite', reasoning: true, reasoningEffort: 'low', priceIn: 0.25, priceOut: 1.5, note: 'flash-lite @ reasoning=low (= Prod-Default); n=90 (gemerged)' },
  // A/B levels (same slug, own id/genId): none → Gemini maps to thinkingLevel MINIMAL (lowest level, < LOW).
  // reasoning:true FORCES the harness to send reasoningEffort='none' (otherwise the use-case default 'low' applies).
  { id: 'gemini-3.1-flash-lite-none', provider: 'vertex', slug: 'gemini-3.1-flash-lite', reasoning: true, reasoningEffort: 'none', priceIn: 0.25, priceOut: 1.5, note: 'A/B reasoning=none (Gemini → thinkingLevel MINIMAL) vs -low/-med' },
  { id: 'gemini-3.1-flash-lite-med', provider: 'vertex', slug: 'gemini-3.1-flash-lite', reasoning: true, reasoningEffort: 'medium', priceIn: 0.25, priceOut: 1.5, note: 'A/B reasoning=medium vs. flash-lite-low' },
  { id: 'gemini-3.0-flash-low', provider: 'vertex', slug: 'gemini-3-flash-preview', reasoning: true, reasoningEffort: 'low', priceIn: 0.5, priceOut: 3.0, note: 'reasoning=low (Prod-Default)' },
  // GPT → Requesty azure/* @region (✅ smoke verified)
  { id: 'gpt-4.1', provider: 'requesty', slug: 'azure/gpt-4.1', reasoning: false, priceIn: 2.0, priceOut: 8.0 },
  { id: 'gpt-4.1-mini', provider: 'requesty', slug: 'azure/gpt-4.1-mini@francecentral', reasoning: false, priceIn: 0.4, priceOut: 1.6 },
  { id: 'o4-mini', provider: 'azure', slug: 'o4-mini', reasoning: true, priceIn: 1.1, priceOut: 4.4, note: 'NATIV Azure (eigenes Deployment, Smoke ✅) — reasont per Default (o-Serie kann kein echtes none). Env: AZURE_OPENAI_ENDPOINT/API_KEY' },
  // gpt-5-mini NATIVE Azure (deployment 'gpt-5-mini', DataZoneStandard EU, resource your-azure-resource).
  // slug = deployment name → the middleware uses it as 'model' (options.model wins over AZURE_OPENAI_DEPLOYMENT,
  // hence NO env collision with o4-mini). The middleware detects gpt-5 as a reasoning model (/gpt-?5/i) →
  // max_completion_tokens, no temperature; 'none' is omitted → reasons at the default. cfg_models row: gpt-5-mini.
  { id: 'gpt-5-mini', provider: 'azure', slug: 'gpt-5-mini', reasoning: true, priceIn: 0.275, priceOut: 2.2, note: 'NATIV Azure (Deployment gpt-5-mini, DataZoneStandard EU). Standard-Tier-Preis. Reasont per Default.' },
  // Open-weight via Requesty (✅ zai/* smoke verified)
  { id: 'glm-5', provider: 'requesty', slug: 'zai/GLM-5', reasoning: true, priceIn: 1.0, priceOut: 3.2, note: 'Preis ~novita; final aus Requesty-Logs' },
  { id: 'glm-4.7', provider: 'requesty', slug: 'zai/GLM-4.7', reasoning: true, priceIn: null, priceOut: null, excludedReason: 'reasoning-heavy (~4.2k Output-Tok/Task, reasont auch bei \'none\') → zu teuer trotz günstiger Token-Preise', note: 'Preis TBD (aus Requesty-Logs)' },
  // GLM-5.1 via Inceptron (NATIVE, no Requesty markup; EU-resident).
  // Slug = Inceptron model ID (verified live against the changelog). cfg_models row in eval/cfg-models-seed.sql.
  // The safety envelope (none->low floor, temp<=0.7 ceiling) is enforced centrally in @loonylabs/llm-middleware
  // >=2.31.0 (MODEL_SAFETY_PROFILES) — no longer here/in cfg_models.
  { id: 'glm-5.1', provider: 'inceptron', slug: 'zai-org/GLM-5.1-FP8', reasoning: true, reasoningRequired: true, priceIn: null, priceOut: null, note: 'Preis TBD aus Inceptron-Dashboard' },
  { id: 'llama-4-maverick', provider: 'requesty', slug: 'novita/meta-llama/llama-4-maverick-17b-128e-instruct-fp8', reasoning: false, priceIn: 0.2, priceOut: 0.85, verifySlug: true, note: '⚠️ 404 = NICHT freigegeben → in Requesty Admin-Panel approven (Modell ist im All-Models-Katalog)' },
  { id: 'minimax-m2.7', provider: 'requesty', slug: 'minimax/minimax-m2.7', reasoning: false, priceIn: 0.3, priceOut: 1.2, verifySlug: true, note: '⚠️ 404 = NICHT freigegeben → approven (novita/fireworks/minimaxi vorhanden); Fallback minimax-m2.5' },
  // Incumbent baseline (current allround) — NATIVE via Bedrock (no Requesty markup,
  // = real production path; existing cfg_models row 'moonshotai.kimi-k2.5')
  // Incumbent (allround prod model). Ran in ALL use cases @ reasoning none (reasoning:true without
  // reasoningEffort → EVAL_REASONING_EFFORT='none' sent) → consistent -none label. Bedrock
  // ignores none → Kimi keeps reasoning folded (inside the output, ↳out).
  { id: 'kimi-k2.5-none', provider: 'bedrock', slug: 'moonshotai.kimi-k2.5', reasoning: true, reasoningEffort: 'none', priceIn: 0.72, priceOut: 3.6, incumbent: true },
  // Kimi K2.6 via Inceptron (EU-resident, ISO 27001). Double comparison value: version upgrade
  // against the K2.5 incumbent AND provider comparison Inceptron vs. Bedrock for the same model family.
  // Smoke 2026-05-30: NO degeneration (no safety profile needed, unlike GLM-5.1), returns clean content
  // at 16k max_tokens. BUT reasoning-verbose (~7.3k tokens/mini task → expensive; 'none'
  // does NOT suppress the reasoning) and latency-heavy (occasional 504 timeouts). Card prices (cache-read $0.25).
  { id: 'kimi-k2.6', provider: 'inceptron', slug: 'moonshotai/Kimi-K2.6', reasoning: true, reasoningRequired: true, priceIn: 0.74, priceOut: 3.5, excludedReason: 'reasoning-only + verbose (~7.3k Output-Tok/Task) → zu teuer trotz günstiger Token-Preise', note: 'EU+ISO27001; latency-heavy; kein Safety-Profil nötig' },
];

// ============================================================================
// Run parameters
// ============================================================================
// Reasoning deliberately at 'none' (product decision + comparability + minimal cost).
// The provider maps edge cases: Gemini 'none'→'min' (no real none), non-reasoning
// models ignore it. o-series/GLM-thinking models that reject 'none' surface as
// errors → then 'low' per candidate as an exception.
export const EVAL_REASONING_EFFORT = 'none' as const;

export const SAMPLES_PER_PROMPT = 3;        // average out temperature noise
export const SEEDS_PER_SEGMENT = 3;          // 3-4 seeds per segment
export const BRAINSTORM_TURNS = 4;           // AI×AI loop length (light mode)
export const ANCHOR_DRIFT_THRESHOLD = 0.5;   // |Δ| score above which a warning is raised

// ============================================================================
// Use cases in scope (scored in isolation). Adventure/extraction/summary: later.
// ============================================================================
export const EVAL_USECASES = ['brainstorming', 'concept', 'sections'] as const;
export type EvalUseCase = (typeof EVAL_USECASES)[number];

/** Gemini candidate → use the secondary judge (Claude), since the primary judge is Gemini. */
export function isGeminiCandidate(c: EvalCandidate): boolean {
  return c.id.startsWith('gemini');
}
