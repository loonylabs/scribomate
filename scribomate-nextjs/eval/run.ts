/**
 * Eval harness — orchestrator. Two separate phases:
 *
 *   GENERATE: produces outputs via the REAL use cases (brainstorm/concept/section)
 *             and persists text+usage to eval/outputs/generations.jsonl.
 *   JUDGE:    reads generations, grades them via the judge (+ LanguageTool for sections),
 *             writes scores to eval/results/eval-history.jsonl.
 *
 * → Iterating on judge prompts = re-run ONLY the judge phase (EVAL_JUDGE_ONLY=1),
 *   WITHOUT regenerating (saves money, same texts).
 *
 * Run (vitest wrapper, see tests/integration/llm-routes/eval-run.live.test.ts):
 *   EVAL_LLM=true [EVAL_ONLY=…] [EVAL_JUDGE_ONLY=1] [EVAL_SAMPLES/TURNS/SEEDS_LIMIT=…]
 */
import { promises as fs } from 'fs';
import path from 'path';
import {
  CANDIDATES, SEGMENTS, SAMPLES_PER_PROMPT, SEEDS_PER_SEGMENT, BRAINSTORM_TURNS, JUDGE,
  JUDGE_VERSION, RUBRIC_VERSION, TESTSET_VERSION, EVAL_REASONING_EFFORT,
  type EvalCandidate, type EvalSegment, type EvalUseCase,
} from './config';
import { type EvalRecord, type Generation } from './types';
import { judge, type JudgeContext } from './judge';
import { checkGerman } from './langtool';

import { adaptiveIdeationUseCase } from '@/usecases/ai-usecases/whiteboard/adaptive-ideation.usecase';
import { conversationReflectionUseCase } from '@/usecases/ai-usecases/agent/ConversationReflectionUseCase';
import { buildInitialMessage } from '@/lib/services/agent/phases/helpers/agentConversationBuilder';
import { generateWhiteboardStoryConceptUseCase } from '@/usecases/ai-usecases/whiteboard/generate-story-concept.usecase';
import { generateWhiteboardStorySectionUseCase } from '@/usecases/ai-usecases/whiteboard/generate-story-section.usecase';
import type { ConversationMessage } from '@/shared/types/whiteboard.types';
import type { WhiteboardStoryConcept, GeneratedWhiteboardSection } from '@/shared/types/whiteboard-story.types';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';

const EVAL_DIR = path.join(process.cwd(), 'eval');
const RESULTS = path.join(EVAL_DIR, 'results', 'eval-history.jsonl');
const GENERATIONS = path.join(EVAL_DIR, 'outputs', 'generations.jsonl');

const SAMPLES = Number(process.env.EVAL_SAMPLES) || SAMPLES_PER_PROMPT;
const TURNS = Number(process.env.EVAL_TURNS) || BRAINSTORM_TURNS;
const SEEDS_LIMIT = Number(process.env.EVAL_SEEDS_LIMIT) || SEEDS_PER_SEGMENT;

interface SeedFile { seeds: { id: string; prompt: string; theme: string }[] }
interface GoldenFile {
  brainstormTranscript: ConversationMessage[];
  concept: WhiteboardStoryConcept;
  characters: CharacterDetail[];
}

async function loadJSON<T>(p: string): Promise<T | null> {
  try { return JSON.parse(await fs.readFile(p, 'utf8')) as T; } catch { return null; }
}
const segById = (id: string) => SEGMENTS.find((s) => s.id === id);
const isGeminiId = (modelId: string) => modelId.startsWith('gemini');
// genId MUST contain the seed index — otherwise several brainstorm seeds of the
// same (uc,model,seg,sample) collide on the same key and 2/3 are dropped during dedup
// (readGenerations + report.aggregate). Concept/sections use a
// single golden input per segment → seed=0.
const genId = (uc: string, model: string, seg: string, sample: number, seed = 0) =>
  `${uc}:${model}:${seg}:${sample}:${seed}`;

interface Usage { inputTokens: number; outputTokens: number; reasoningTokens: number }
function usage(result: unknown): Usage {
  const r = result as { inputTokens?: number; outputTokens?: number; reasoningTokens?: number };
  return { inputTokens: r.inputTokens ?? 0, outputTokens: r.outputTokens ?? 0, reasoningTokens: r.reasoningTokens ?? 0 };
}
function costUsd(c: EvalCandidate, u: Usage): number | null {
  if (c.priceIn == null || c.priceOut == null) return null;
  return (u.inputTokens * c.priceIn + (u.outputTokens + u.reasoningTokens) * c.priceOut) / 1_000_000;
}

interface Gen { text: string; usage: Usage }

// --- Generation adapters (real use cases, model = candidate slug) ---
// Faithful AI×AI brainstorm — 1:1 with `whiteboardStoryPhase` (Mira + Classic):
//   Turn 1 = buildInitialMessage(seed) → ideator (adaptiveIdeation) → reflector
//   (conversationReflection) produces the next user message (NO canonical
//   string anymore). BOTH roles run on the candidate model. reasoning fixed at 'none'
//   for ALL candidates (comparability, = Mira's real setting). Fixed `turns`
//   rounds (no readiness early exit → comparable across candidates).
async function genBrainstorm(c: EvalCandidate, seedPrompt: string, _theme: string, seg: EvalSegment, turns: number): Promise<Gen> {
  const history: ConversationMessage[] = [];
  const acc: Usage = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0 };
  const add = (u: Usage) => { acc.inputTokens += u.inputTokens; acc.outputTokens += u.outputTokens; acc.reasoningTokens += u.reasoningTokens; };

  // Turn 1 as in production: seed (Mira derivedPitch / Classic user prompt) wrapped.
  let userMessage = buildInitialMessage(seedPrompt, 'de');
  let readinessScore = 0;

  for (let round = 1; round <= turns; round++) {
    // Ideator (candidate). Params 1:1 with the pipeline: context {}, showTopicSwitch false, mode light.
    const ideation = await adaptiveIdeationUseCase.execute({
      userMessage,
      context: {},
      conversationHistory: history,
      model: c.slug,
      bookLanguage: 'de',
      bookType: seg.bookType,
      targetAgeGroup: seg.ageTarget,
      showTopicSwitch: false,
      mode: 'light',
      prompt: userMessage,
      reasoningEffort: 'none',
    });
    const ts = new Date().toISOString();
    history.push({ role: 'user', content: userMessage, timestamp: ts });
    history.push({ role: 'assistant', content: ideation.response.assistantMessage ?? ideation.generatedContent ?? '', timestamp: ts });
    add(usage(ideation));
    readinessScore = ideation.response.readinessScore ?? 0;

    if (round === turns) break; // last round: no further user message (as in the pipeline)

    // Reflector (candidate) → contextual next user message.
    const reflection = await conversationReflectionUseCase.execute({
      prompt: { conversationHistory: history, concept: seedPrompt, roundNumber: round, totalRounds: turns, readinessScore, bookType: seg.bookType },
      bookLanguage: 'de',
      model: c.slug,
      reasoningEffort: 'none',
    });
    add(usage(reflection));
    userMessage = reflection.nextMessage;
  }
  return { text: history.map((m) => `${m.role}: ${m.content}`).join('\n\n'), usage: acc };
}

async function genConcept(c: EvalCandidate, golden: GoldenFile, seg: EvalSegment): Promise<Gen> {
  const res = await generateWhiteboardStoryConceptUseCase.execute({
    prompt: { conversationHistory: golden.brainstormTranscript, sectionCount: 4, bookType: seg.bookType, targetAgeGroup: seg.ageTarget },
    bookLanguage: 'de',
    model: c.slug,
    ...(c.reasoning ? { reasoningEffort: c.reasoningEffort ?? EVAL_REASONING_EFFORT } : {}),
  });
  return { text: JSON.stringify(res.concept, null, 2), usage: usage(res) };
}

async function genSection(c: EvalCandidate, golden: GoldenFile, seg: EvalSegment): Promise<Gen> {
  const res = await generateWhiteboardStorySectionUseCase.execute({
    prompt: { concept: golden.concept, characters: golden.characters, sectionIndex: 0, previousSections: [] as GeneratedWhiteboardSection[], bookType: seg.bookType, targetAgeGroup: seg.ageTarget },
    bookLanguage: 'de',
    model: c.slug,
    ...(c.reasoning ? { reasoningEffort: c.reasoningEffort ?? EVAL_REASONING_EFFORT } : {}),
  });
  return { text: res.section?.content ?? '', usage: usage(res) };
}

function mkGeneration(uc: EvalUseCase, c: EvalCandidate, seg: EvalSegment, sample: number, seed: number, gen: Gen, date: string): Generation {
  return {
    genId: genId(uc, c.id, seg.id, sample, seed), date, usecase: uc, segment: seg.id, bookType: seg.bookType,
    model: c.id, provider: c.provider, sampleIndex: sample, text: gen.text,
    inputTokens: gen.usage.inputTokens, outputTokens: gen.usage.outputTokens,
    reasoningTokens: gen.usage.reasoningTokens, costUsd: costUsd(c, gen.usage),
  };
}
function errGeneration(uc: EvalUseCase, c: EvalCandidate, seg: EvalSegment, sample: number, seed: number, e: unknown, date: string): Generation {
  return {
    genId: genId(uc, c.id, seg.id, sample, seed), date, usecase: uc, segment: seg.id, bookType: seg.bookType,
    model: c.id, provider: c.provider, sampleIndex: sample, text: '',
    inputTokens: 0, outputTokens: 0, reasoningTokens: 0, costUsd: null,
    error: e instanceof Error ? e.message : String(e),
  };
}

// ---------------------------------------------------------------------------
// GENERATE phase → persists texts
// ---------------------------------------------------------------------------
/** genIds already generated successfully (text present, no error) → resume skip. */
async function doneGenerationIds(): Promise<Set<string>> {
  const raw = await fs.readFile(GENERATIONS, 'utf8').catch(() => '');
  const done = new Set<string>();
  for (const line of raw.split('\n').filter(Boolean)) {
    const g = JSON.parse(line) as Generation;
    if (!g.error && g.text) done.add(g.genId);
    else done.delete(g.genId); // last state wins: a later error reopens the entry
  }
  return done;
}

async function generateAll(cands: EvalCandidate[]): Promise<Generation[]> {
  const gens: Generation[] = [];
  const date = new Date().toISOString();
  await fs.mkdir(path.dirname(GENERATIONS), { recursive: true });
  // Resume: do NOT regenerate what was already persisted successfully (saves money
  // after a timeout/abort). Incremental append per call → nothing gets lost.
  const done = await doneGenerationIds();
  let skipped = 0;
  const record = async (g: Generation) => {
    await fs.appendFile(GENERATIONS, JSON.stringify(g) + '\n', 'utf8');
    if (!g.error && g.text) done.add(g.genId);
    gens.push(g);
  };
  for (const c of cands) {
    for (const seg of SEGMENTS) {
      console.log(`▶ generate ${c.id} / ${seg.id}`);
      const seedFile = await loadJSON<SeedFile>(path.join(EVAL_DIR, 'seeds', `${seg.id}.json`));
      const golden = await loadJSON<GoldenFile>(path.join(EVAL_DIR, 'golden', `${seg.id}.json`));
      for (let s = 0; s < SAMPLES; s++) {
        if (seedFile) {
          const seeds = seedFile.seeds.slice(0, SEEDS_LIMIT);
          for (let si = 0; si < seeds.length; si++) {
            if (done.has(genId('brainstorming', c.id, seg.id, s, si))) { skipped++; continue; }
            try { await record(mkGeneration('brainstorming', c, seg, s, si, await genBrainstorm(c, seeds[si].prompt, seeds[si].theme, seg, TURNS), date)); }
            catch (e) { await record(errGeneration('brainstorming', c, seg, s, si, e, date)); }
          }
        }
        if (golden) {
          if (done.has(genId('concept', c.id, seg.id, s))) { skipped++; }
          else {
            try { await record(mkGeneration('concept', c, seg, s, 0, await genConcept(c, golden, seg), date)); }
            catch (e) { await record(errGeneration('concept', c, seg, s, 0, e, date)); }
          }
          if (done.has(genId('sections', c.id, seg.id, s))) { skipped++; }
          else {
            try { await record(mkGeneration('sections', c, seg, s, 0, await genSection(c, golden, seg), date)); }
            catch (e) { await record(errGeneration('sections', c, seg, s, 0, e, date)); }
          }
        }
      }
    }
  }
  if (skipped) console.log(`Resume: ${skipped} bereits generierte genIds übersprungen.`);
  return gens;
}

async function readGenerations(only: string[]): Promise<Generation[]> {
  const raw = await fs.readFile(GENERATIONS, 'utf8').catch(() => '');
  const all = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Generation);
  // Dedupe to the newest generation per genId (last line wins).
  const byId = new Map<string, Generation>();
  for (const g of all) byId.set(g.genId, g);
  const list = [...byId.values()];
  return only.length ? list.filter((g) => only.includes(g.model)) : list;
}

// ---------------------------------------------------------------------------
// JUDGE phase → reads generations, writes scores
// ---------------------------------------------------------------------------
/** genIds already graded under the CURRENT judge version (no error) → resume skip. */
async function judgedIds(): Promise<Set<string>> {
  const raw = await fs.readFile(RESULTS, 'utf8').catch(() => '');
  const done = new Set<string>();
  for (const line of raw.split('\n').filter(Boolean)) {
    const r = JSON.parse(line) as EvalRecord;
    if (r.judgeVersion !== JUDGE_VERSION) continue;
    if (!r.error) done.add(r.genId);
    else done.delete(r.genId); // a retry after an error stays open
  }
  return done;
}

async function judgeAll(gens: Generation[]): Promise<EvalRecord[]> {
  const records: EvalRecord[] = [];
  const date = new Date().toISOString();
  await fs.mkdir(path.dirname(RESULTS), { recursive: true });
  // Resume + incremental append: do not re-grade genIds already graded (same judge version)
  // — a re-run pays only for the rest. EVAL_JUDGE_ONLY with a
  // CHANGED judge prompt → bump the version so everything gets re-graded.
  const done = await judgedIds();
  let skipped = 0;
  const emit = async (r: EvalRecord) => { await fs.appendFile(RESULTS, JSON.stringify(r) + '\n', 'utf8'); records.push(r); };
  for (const g of gens) {
    const seg = segById(g.segment);
    if (!seg) continue;
    if (done.has(g.genId)) { skipped++; continue; }
    const base = {
      date, genId: g.genId, usecase: g.usecase, segment: g.segment, bookType: g.bookType, model: g.model,
      provider: g.provider, judgeVersion: JUDGE_VERSION, rubricVersion: RUBRIC_VERSION, testSetVersion: TESTSET_VERSION,
      sampleIndex: g.sampleIndex, inputTokens: g.inputTokens, outputTokens: g.outputTokens,
      reasoningTokens: g.reasoningTokens, costUsd: g.costUsd,
    };
    if (g.error || !g.text) {
      await emit({ ...base, judgeModel: JUDGE.primary.label, dimScores: {}, blended: 0, langtoolErrorsPer1k: null, error: g.error || 'leerer Text' });
      continue;
    }
    try {
      const ctx: JudgeContext = { segmentLabel: seg.label, ageTarget: seg.ageTarget, bookType: seg.bookType };
      const useSecondary = isGeminiId(g.model) && process.env.EVAL_PRIMARY_JUDGE_ONLY !== '1';
      const lt = g.usecase === 'sections' ? await checkGerman(g.text) : null;
      const { score, judgeLabel } = await judge(g.usecase, g.text, ctx, useSecondary);
      await emit({ ...base, judgeModel: judgeLabel, dimScores: score.dimScores, blended: score.blended, rationale: score.rationale, langtoolErrorsPer1k: lt?.errorsPer1k ?? null });
    } catch (e) {
      await emit({ ...base, judgeModel: JUDGE.primary.label, dimScores: {}, blended: 0, langtoolErrorsPer1k: null, error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (skipped) console.log(`Resume: ${skipped} bereits benotete genIds übersprungen.`);
  return records;
}

export async function runEval(): Promise<{ ok: number; total: number; judgeOnly: boolean; generateOnly: boolean }> {
  const only = (process.env.EVAL_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
  const judgeOnly = process.env.EVAL_JUDGE_ONLY === '1';
  const generateOnly = process.env.EVAL_GENERATE_ONLY === '1';
  if (judgeOnly) {
    const gens = await readGenerations(only);
    console.log(`Judge-only: ${gens.length} bestehende Generations benoten (Judge ${JUDGE_VERSION}, Resume aktiv).`);
    const records = await judgeAll(gens);
    const ok = records.filter((r) => !r.error).length;
    console.log(`Fertig: ${ok}/${records.length} neue Scores → ${RESULTS}.`);
    return { ok, total: records.length, judgeOnly, generateOnly };
  }
  // Default run: skip candidates with an unconfirmed verifySlug AND excluded ones (excludedReason).
  // They can still be forced via EVAL_ONLY=<id>.
  const cands = CANDIDATES.filter((c) => (only.length ? only.includes(c.id) : (!c.verifySlug && !c.excludedReason)));
  console.log(`Generate${generateOnly ? '' : '+Judge'}: ${cands.length} Kandidaten × ${SEGMENTS.length} Segmente (samples=${SAMPLES}, turns=${TURNS}, seeds=${SEEDS_LIMIT}, Resume aktiv)`);
  await generateAll(cands);
  if (generateOnly) {
    console.log('Generate-only: Judge übersprungen (EVAL_GENERATE_ONLY=1). Später EVAL_JUDGE_ONLY=1 benoten.');
    return { ok: 0, total: 0, judgeOnly, generateOnly };
  }
  // Judge the FULL persisted set of the scope (incl. any generated earlier and
  // skipped on resume) — not only the ones newly produced in this run.
  const gens = await readGenerations(only.length ? only : cands.map((c) => c.id));
  const records = await judgeAll(gens);
  const ok = records.filter((r) => !r.error).length;
  console.log(`Fertig: ${ok}/${records.length} neue Scores → ${RESULTS}.`);
  return { ok, total: records.length, judgeOnly, generateOnly };
}

if (process.env.EVAL_RUN === '1') {
  if (process.env.EVAL_LLM !== 'true') { console.error('Abbruch: EVAL_LLM=true erforderlich.'); process.exitCode = 1; }
  else runEval().catch((e) => { console.error(e); process.exitCode = 1; });
}
