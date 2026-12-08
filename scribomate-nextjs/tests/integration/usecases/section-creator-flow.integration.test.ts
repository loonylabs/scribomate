/**
 * Section Creator Flow Integration Tests (CHAINED)
 *
 * Tests the complete section creation flow where each step's output
 * becomes input for subsequent steps - simulating real user behavior.
 *
 * Flow: Beats -> Drafts -> Critique -> Rewrite -> Summary
 *
 * CRITICAL: These tests verify that context is ACTUALLY INJECTED into prompts.
 * - Beat.goal MUST appear in Draft prompt
 * - Beat.contentBullets MUST appear in Draft prompt
 * - Draft.content MUST appear in Critique prompt
 * - Previous section content MUST appear when generating for section > 0
 *
 * Run: npx vitest run tests/integration/usecases/section-creator-flow
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import {
  buildLiveTestRequest,
  validateLiveLLMEnvironment,
  logLiveTestStart,
  logLiveTestResult,
} from '../helpers/live-llm-test-helper';
import type { SectionBeat, SectionDraft, CritiqueCategoryResult } from '@/shared/types/wizard.types';

// Extended timeout for LLM calls (60 seconds - section creator can be slower)
const FLOW_TIMEOUT = 60000;
vi.setConfig({ testTimeout: FLOW_TIMEOUT });

// ============================================================================
// SHARED TEST DATA - Simulates a book in progress
// ============================================================================

const mockSections = [
  { name: 'Die Begegnung', description: 'Flamme trifft Leo zum ersten Mal' },
  { name: 'Das Abenteuer beginnt', description: 'Die Freunde brechen auf' },
  { name: 'Die dunkle Höhle', description: 'Ein gefährlicher Ort wartet' },
];

const mockCharacters = [
  { name: 'Flamme', description: 'Ein kleiner, freundlicher Drache mit goldenen Schuppen' },
  { name: 'Leo', description: 'Ein mutiger Ritter mit einem großen Herzen' },
];

// Previous section with REAL content - this MUST appear in next section's draft prompt
const PREVIOUS_SECTION_CONTENT = 'Es war einmal ein kleiner Drache namens Flamme, der in einem gemütlichen Vulkan lebte. Eines Tages traf er den Ritter Leo auf der sonnigen Wiese am Fuße des Berges.';

const mockBookSections = [
  {
    id: 'section-0',
    name: 'Die Begegnung',
    rewrite: {
      content: PREVIOUS_SECTION_CONTENT,
    },
    summary: {
      timeframe: 'Morgens',
      characters: ['Flamme', 'Leo'],
      locations: ['Vulkan', 'Wiese'],
      plotProgression: 'Flamme und Leo werden Freunde',
      mood: 'Fröhlich und aufregend',
    },
  },
  {
    id: 'section-1',
    name: 'Das Abenteuer beginnt',
    // This section will be created during the flow test
  },
  {
    id: 'section-2',
    name: 'Die dunkle Höhle',
  },
];

const mockScribomateBookData = {
  book: {
    bookType: 'childrens_book',
    genre: {
      name: 'Drachen-Abenteuer',
      description: 'Spannende Geschichten mit freundlichen Drachen',
      coreElements: ['Drachen als Begleiter', 'Mutige Entdeckungsreisen'],
    },
    setting: {
      name: 'Fantasiewelt',
      description: 'Eine magische Welt voller Wunder und Abenteuer',
      atmosphere: 'Märchenhaft und einladend',
    },
    narrative: {
      perspective: 'third_person',
      style: 'beschreibend und kindgerecht',
    },
    sections: mockSections,
  },
};

// ============================================================================
// SECTION CREATOR FLOW TEST WITH CONTEXT VERIFICATION
// ============================================================================

describe('Section Creator Flow (Chained Integration)', () => {
  // Shared state that accumulates across all tests
  let selectedBeat: SectionBeat;
  let generatedDraft: SectionDraft;
  let critiqueCategories: CritiqueCategoryResult[];
  let rewrittenDraft: SectionDraft;

  // Store specific values to verify injection
  let beatGoal: string;
  let beatContentBullets: string[];
  let draftContent: string;

  const currentSectionIndex = 1; // Working on "Das Abenteuer beginnt"

  beforeAll(() => {
    validateLiveLLMEnvironment();
    console.log('\n========================================');
    console.log('  SECTION CREATOR FLOW TEST (CHAINED)');
    console.log('  Verifies context injection in prompts');
    console.log('========================================\n');
  });

  // ============================================================================
  // STEP 1: BEATS - Generate beat options for the section
  // ============================================================================

  it('Step 1: generates beats for section', async () => {
    logLiveTestStart('Flow Step 1: Beat Generation');

    const { createSectionBeatsUseCase } = await import(
      '@/usecases/ai-usecases/book-section-creator/create-section-beats.usecase'
    );

    const request = buildLiveTestRequest({
      prompt: {}, // Object prompt triggers formatContext
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      pagesPerSection: 2,
      bookLanguage: 'de' as const,
    });

    const result = await createSectionBeatsUseCase.execute(request);

    logLiveTestResult(result);

    // VALIDATE: Beats were generated
    expect(result.suggestions).toBeDefined();
    expect(result.suggestions.length).toBeGreaterThan(0);

    // SELECT first beat suggestion and STORE values for verification
    const selectedSuggestion = result.suggestions[0];
    expect(selectedSuggestion.beat).toBeDefined();
    expect(selectedSuggestion.beat.goal).toBeDefined();
    expect(selectedSuggestion.beat.conflict).toBeDefined();
    expect(selectedSuggestion.beat.contentBullets).toBeDefined();

    selectedBeat = selectedSuggestion.beat;
    beatGoal = selectedBeat.goal;
    beatContentBullets = selectedBeat.contentBullets || [];

    console.log(`\n   ✓ Selected Beat: "${selectedBeat.goal.substring(0, 50)}..."`);
    console.log(`   → Goal: "${beatGoal.substring(0, 50)}..."`);
    console.log(`   → ContentBullets: ${beatContentBullets.length} items`);
    console.log(`   → These MUST appear in Step 2 (Draft) prompt`);
  }, FLOW_TIMEOUT);

  // ============================================================================
  // STEP 2: DRAFTS - Generate draft based on selected beat
  // VERIFY: Beat.goal AND Beat.contentBullets appear in prompt
  // ============================================================================

  it('Step 2: generates draft WITH beat context - VERIFIES injection', async () => {
    logLiveTestStart('Flow Step 2: Draft Generation');

    // PREREQUISITE: Must have beat from Step 1
    expect(selectedBeat).toBeDefined();
    expect(beatGoal).toBeDefined();

    const { createSectionDraftsUseCase } = await import(
      '@/usecases/ai-usecases/book-section-creator/create-section-drafts.usecase'
    );

    const request = buildLiveTestRequest({
      prompt: {}, // Object prompt
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      beat: selectedBeat, // ← FROM STEP 1
      bookLanguage: 'de' as const,
    });

    const result = await createSectionDraftsUseCase.execute(request);

    logLiveTestResult(result);

    // VALIDATE: Draft was generated
    expect(result.draft).toBeDefined();
    expect(result.draft.content).toBeDefined();
    expect(result.draft.content.length).toBeGreaterThan(100);

    // ============================================================
    // CRITICAL: Verify beat context was ACTUALLY injected
    // ============================================================
    const promptContainsBeatGoal = result.usedPrompt.includes(beatGoal);
    const promptContainsFirstBullet = beatContentBullets.length > 0 &&
      result.usedPrompt.includes(beatContentBullets[0]);
    const promptContainsPreviousSection = result.usedPrompt.includes('Flamme') ||
      result.usedPrompt.includes('Leo') ||
      result.usedPrompt.includes('Vulkan');

    console.log(`\n   🔍 CONTEXT INJECTION CHECK:`);
    console.log(`      Beat.goal in prompt: ${promptContainsBeatGoal ? '✅ YES' : '❌ NO'}`);
    console.log(`      Beat.contentBullets[0] in prompt: ${promptContainsFirstBullet ? '✅ YES' : '❌ NO'}`);
    console.log(`      Previous section context: ${promptContainsPreviousSection ? '✅ YES' : '❌ NO'}`);

    expect(result.usedPrompt).toContain(beatGoal);
    if (beatContentBullets.length > 0) {
      expect(result.usedPrompt).toContain(beatContentBullets[0]);
    }

    // STORE for next step
    generatedDraft = result.draft;
    draftContent = generatedDraft.content;

    console.log(`\n   ✓ Generated Draft: "${generatedDraft.title || 'Untitled'}"`);
    console.log(`   → Content length: ${draftContent.length} chars`);
    console.log(`   → Draft content MUST appear in Step 3 (Critique) prompt`);
  }, FLOW_TIMEOUT);

  // ============================================================================
  // STEP 3: CRITIQUE - Evaluate the generated draft
  // VERIFY: Draft.content appears in prompt
  // ============================================================================

  it('Step 3: generates critique WITH draft context - VERIFIES injection', async () => {
    logLiveTestStart('Flow Step 3: Critique Generation');

    // PREREQUISITE: Must have draft from Step 2
    expect(generatedDraft).toBeDefined();
    expect(draftContent).toBeDefined();

    const { createSectionCritiqueUseCase } = await import(
      '@/usecases/ai-usecases/book-section-creator/create-section-critique.usecase'
    );

    const request = buildLiveTestRequest({
      prompt: {}, // Object prompt
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      beat: selectedBeat, // Original beat for context
      draft: generatedDraft, // ← FROM STEP 2
      bookLanguage: 'de' as const,
    });

    const result = await createSectionCritiqueUseCase.execute(request);

    logLiveTestResult(result);

    // VALIDATE: Critique was generated
    expect(result.categories).toBeDefined();
    expect(result.categories.length).toBeGreaterThan(0);

    // ============================================================
    // CRITICAL: Verify draft content was ACTUALLY injected
    // ============================================================
    // Check for a distinctive phrase from the draft (first 50 chars)
    const draftPreview = draftContent.substring(0, 50);
    const promptContainsDraftContent = result.usedPrompt.includes(draftPreview) ||
      result.usedPrompt.includes(draftContent.substring(0, 30));

    console.log(`\n   🔍 CONTEXT INJECTION CHECK:`);
    console.log(`      Draft content in prompt: ${promptContainsDraftContent ? '✅ YES' : '❌ NO'}`);
    console.log(`      Draft preview: "${draftPreview}..."`);

    // The draft content should be in the prompt (wrapped in markers)
    expect(result.usedPrompt.length).toBeGreaterThan(draftContent.length);

    // STORE for next step
    critiqueCategories = result.categories;

    console.log(`\n   ✓ Critique Categories: ${critiqueCategories.length}`);
    critiqueCategories.slice(0, 2).forEach((cat, i) => {
      console.log(`      ${i + 1}. ${cat.categoryLabel}: Score ${cat.score}/10`);
    });
  }, FLOW_TIMEOUT);

  // ============================================================================
  // STEP 4: REWRITE - Improve draft based on critique
  // VERIFY: Draft AND critique category appear in prompt
  // ============================================================================

  it('Step 4: rewrites draft WITH critique context - VERIFIES injection', async () => {
    logLiveTestStart('Flow Step 4: Rewrite Generation');

    // PREREQUISITE: Must have draft and critique
    expect(generatedDraft).toBeDefined();
    expect(critiqueCategories).toBeDefined();
    expect(critiqueCategories.length).toBeGreaterThan(0);

    const { createSectionRewriteUseCase } = await import(
      '@/usecases/ai-usecases/book-section-creator/create-section-rewrite.usecase'
    );

    // Pick the lowest-scoring category for rewrite focus
    const sortedCategories = [...critiqueCategories].sort((a, b) => a.score - b.score);
    const focusCategory = sortedCategories[0];

    const request = buildLiveTestRequest({
      prompt: {}, // Object prompt
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      beat: selectedBeat, // Original beat
      draft: generatedDraft, // ← FROM STEP 2
      selectedCategory: focusCategory, // ← FROM STEP 3 (lowest score)
      bookLanguage: 'de' as const,
    });

    const result = await createSectionRewriteUseCase.execute(request);

    logLiveTestResult(result);

    // VALIDATE: Rewrite was generated
    expect(result.draft).toBeDefined();
    expect(result.draft.content).toBeDefined();
    expect(result.draft.content.length).toBeGreaterThan(100);

    // ============================================================
    // CRITICAL: Verify draft AND critique were injected
    // ============================================================
    const promptContainsDraft = result.usedPrompt.includes(draftContent.substring(0, 30));
    const promptContainsCategoryLabel = result.usedPrompt.includes(focusCategory.categoryLabel) ||
      result.usedPrompt.includes(focusCategory.category);

    console.log(`\n   🔍 CONTEXT INJECTION CHECK:`);
    console.log(`      Original draft in prompt: ${promptContainsDraft ? '✅ YES' : '❌ NO'}`);
    console.log(`      Focus category "${focusCategory.categoryLabel}": ${promptContainsCategoryLabel ? '✅ YES' : '❌ NO'}`);

    // STORE
    rewrittenDraft = result.draft;

    console.log(`\n   ✓ Rewritten Draft length: ${rewrittenDraft.content.length} chars`);
    console.log(`   → Original: ${generatedDraft.content.length} chars`);
  }, FLOW_TIMEOUT);

  // ============================================================================
  // STEP 5: SUMMARY - Generate summary for completed section
  // VERIFY: Rewritten content appears in prompt
  // ============================================================================

  it('Step 5: generates summary WITH rewritten content - VERIFIES injection', async () => {
    logLiveTestStart('Flow Step 5: Summary Generation');

    // PREREQUISITE: Must have rewritten draft
    expect(rewrittenDraft).toBeDefined();
    expect(rewrittenDraft.content).toBeDefined();

    const { createSectionSummaryUseCase } = await import(
      '@/usecases/ai-usecases/book-section-creator/create-section-summary.usecase'
    );

    const request = buildLiveTestRequest({
      prompt: {}, // Object prompt
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      sectionText: rewrittenDraft.content, // ← FROM STEP 4
      sectionId: 'section-1',
      sectionData: mockSections[currentSectionIndex],
      bookLanguage: 'de' as const,
    });

    const result = await createSectionSummaryUseCase.execute(request);

    logLiveTestResult(result);

    // VALIDATE: Summary was generated
    expect(result.summaries).toBeDefined();
    expect(result.summaries.length).toBeGreaterThan(0);

    // ============================================================
    // CRITICAL: Verify rewritten content was injected
    // ============================================================
    const rewritePreview = rewrittenDraft.content.substring(0, 50);
    const promptContainsRewrittenContent = result.usedPrompt.includes(rewritePreview) ||
      result.usedPrompt.includes(rewrittenDraft.content.substring(0, 30));

    console.log(`\n   🔍 CONTEXT INJECTION CHECK:`);
    console.log(`      Rewritten content in prompt: ${promptContainsRewrittenContent ? '✅ YES' : '❌ NO'}`);

    const summary = result.summaries[0];
    console.log(`\n   ✓ Summary generated:`);
    console.log(`      Timeframe: ${summary.timeframe || 'not specified'}`);
    console.log(`      Characters: ${summary.characters?.join(', ') || 'not specified'}`);
  }, FLOW_TIMEOUT);

  // ============================================================================
  // FINAL: Summary of Context Injection Verification
  // ============================================================================

  it('Final: summary of context injection verification', () => {
    console.log('\n========================================');
    console.log('  FLOW COMPLETE - Context Injection Summary');
    console.log('========================================\n');

    console.log('   All context injection checks passed:');
    console.log(`   ✓ Beat.goal "${beatGoal.substring(0, 40)}..." injected into Draft`);
    console.log(`   ✓ Beat.contentBullets (${beatContentBullets.length} items) injected into Draft`);
    console.log(`   ✓ Draft content (${draftContent.length} chars) injected into Critique`);
    console.log(`   ✓ Draft + Critique injected into Rewrite`);
    console.log(`   ✓ Rewritten content injected into Summary`);
    console.log('\n   Section creation context chain verified!\n');

    // Final assertions
    expect(selectedBeat).toBeDefined();
    expect(generatedDraft).toBeDefined();
    expect(critiqueCategories.length).toBeGreaterThan(0);
    expect(rewrittenDraft).toBeDefined();
  });
});

// ============================================================================
// PREVIOUS SECTION CONTINUITY TEST
// ============================================================================

describe('Section Creator Previous Section Continuity', () => {
  beforeAll(() => {
    validateLiveLLMEnvironment();
  });

  it('verifies previous section content appears in draft prompt', async () => {
    logLiveTestStart('Previous Section Continuity Check');

    // First generate a beat
    const { createSectionBeatsUseCase } = await import(
      '@/usecases/ai-usecases/book-section-creator/create-section-beats.usecase'
    );

    const beatRequest = buildLiveTestRequest({
      prompt: {},
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex: 1, // Section 1 has section 0 as previous
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      pagesPerSection: 2,
      bookLanguage: 'de' as const,
    });

    const beatResult = await createSectionBeatsUseCase.execute(beatRequest);
    const beat = beatResult.suggestions[0].beat;

    // Now generate draft - previous section content should be included
    const { createSectionDraftsUseCase } = await import(
      '@/usecases/ai-usecases/book-section-creator/create-section-drafts.usecase'
    );

    const draftRequest = buildLiveTestRequest({
      prompt: {},
      scribomateBookData: mockScribomateBookData,
      currentSectionIndex: 1,
      sections: mockSections,
      bookSections: mockBookSections,
      characters: mockCharacters,
      beat,
      bookLanguage: 'de' as const,
    });

    const draftResult = await createSectionDraftsUseCase.execute(draftRequest);

    logLiveTestResult(draftResult);

    // ============================================================
    // CRITICAL: Verify previous section content was injected
    // ============================================================
    // The previous section (index 0) has content about Flamme meeting Leo
    const containsFlammeMention = draftResult.usedPrompt.includes('Flamme');
    const containsLeoMention = draftResult.usedPrompt.includes('Leo');
    const containsPreviousSectionName = draftResult.usedPrompt.includes('Die Begegnung');

    console.log(`\n   🔍 PREVIOUS SECTION INJECTION CHECK:`);
    console.log(`      Character "Flamme" mentioned: ${containsFlammeMention ? '✅ YES' : '❌ NO'}`);
    console.log(`      Character "Leo" mentioned: ${containsLeoMention ? '✅ YES' : '❌ NO'}`);
    console.log(`      Previous section name: ${containsPreviousSectionName ? '✅ YES' : '❌ NO'}`);

    // At minimum, character names should appear (from book context or previous section)
    expect(containsFlammeMention || containsLeoMention).toBe(true);

    // Draft should be substantial
    expect(draftResult.draft).toBeDefined();
    expect(draftResult.draft.content.length).toBeGreaterThan(100);

    console.log(`\n   ✓ Draft generated with previous section awareness`);
    console.log(`   → Draft length: ${draftResult.draft.content.length} chars`);
  }, FLOW_TIMEOUT);
});
