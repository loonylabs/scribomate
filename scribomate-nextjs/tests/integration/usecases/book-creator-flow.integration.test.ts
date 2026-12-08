/**
 * Book Creator Flow Integration Tests (CHAINED)
 *
 * Tests the complete book creation flow where each step's output
 * becomes context for subsequent steps - simulating real user behavior.
 *
 * Flow: Genre -> Character -> Setting -> Audience -> Plot -> Narrative
 *
 * CRITICAL: These tests verify that context is ACTUALLY INJECTED into prompts.
 * Each step checks that previous step's output appears in the usedPrompt.
 *
 * Run: npx vitest run tests/integration/usecases/book-creator-flow
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import {
  validateLiveLLMEnvironment,
  logLiveTestStart,
  logLiveTestResult,
} from '../helpers/live-llm-test-helper';
import { FlowTestContext, createFlowContext } from '../helpers/flow-test-context';

// Extended timeout for LLM calls (45 seconds per test - flow tests may be slower)
const FLOW_TIMEOUT = 45000;
vi.setConfig({ testTimeout: FLOW_TIMEOUT });

// ============================================================================
// BOOK CREATOR FULL FLOW TEST WITH CONTEXT VERIFICATION
// ============================================================================

describe('Book Creator Flow (Chained Integration)', () => {
  // Shared context that accumulates across all tests
  let flow: FlowTestContext;

  // Store ACTUAL generated values to verify injection
  let generatedGenreName: string;
  let generatedCharacterName: string;
  let generatedSettingName: string;

  beforeAll(() => {
    validateLiveLLMEnvironment();
    flow = createFlowContext('de', 'Kinderbuch');
    console.log('\n========================================');
    console.log('  BOOK CREATOR FLOW TEST (CHAINED)');
    console.log('  Verifies context injection in prompts');
    console.log('========================================\n');
  });

  // ============================================================================
  // STEP 1: GENRE (No prior context)
  // ============================================================================

  it('Step 1: generates genre (no prior context)', async () => {
    logLiveTestStart('Flow Step 1: Genre Generation');

    const { createGenreUseCase } = await import(
      '@/usecases/ai-usecases/book-creator/create-genre.usecase'
    );

    const request = flow.buildRequest({
      prompt: 'Erstelle ein Fantasy-Abenteuer Genre für ein Kinderbuch über einen kleinen Drachen',
    });

    const result = await createGenreUseCase.execute(request);

    logLiveTestResult(result);

    // VALIDATE: Genre was generated
    expect(result.genres).toBeDefined();
    expect(result.genres.length).toBeGreaterThan(0);

    // SELECT and STORE the actual generated name
    const selectedGenre = result.genres[0];
    expect(selectedGenre.name).toBeDefined();
    expect(selectedGenre.description).toBeDefined();

    generatedGenreName = selectedGenre.name;
    flow.selectGenre(selectedGenre);

    console.log(`\n   ✓ Selected Genre: "${generatedGenreName}"`);
    console.log(`   → This name MUST appear in Step 2 prompt`);
  }, FLOW_TIMEOUT);

  // ============================================================================
  // STEP 2: CHARACTER (With genre context)
  // VERIFY: Genre name appears in prompt
  // ============================================================================

  it('Step 2: generates character WITH genre context - VERIFIES injection', async () => {
    logLiveTestStart('Flow Step 2: Character Generation');

    // PREREQUISITE
    expect(flow.has('genre')).toBe(true);
    expect(generatedGenreName).toBeDefined();

    const { createCharacterUseCase } = await import(
      '@/usecases/ai-usecases/book-creator/create-character.usecase'
    );

    const request = flow.buildRequest({
      prompt: 'Erstelle den Hauptcharakter - einen kleinen goldenen Drachen namens Flamme',
    });

    const result = await createCharacterUseCase.execute(request);

    logLiveTestResult(result);

    // VALIDATE: Character was generated
    expect(result.characters).toBeDefined();
    expect(result.characters.length).toBeGreaterThan(0);

    // ============================================================
    // CRITICAL: Verify genre context was ACTUALLY injected
    // ============================================================
    const promptContainsGenre = result.usedPrompt.includes(generatedGenreName);
    console.log(`\n   🔍 CONTEXT INJECTION CHECK:`);
    console.log(`      Genre "${generatedGenreName}" in prompt: ${promptContainsGenre ? '✅ YES' : '❌ NO'}`);

    expect(result.usedPrompt).toContain(generatedGenreName);

    // SELECT and STORE
    const selectedCharacter = result.characters[0];
    generatedCharacterName = selectedCharacter.name;
    flow.selectCharacter(selectedCharacter);

    console.log(`   ✓ Selected Character: "${generatedCharacterName}"`);
    console.log(`   → Genre + Character MUST appear in Step 3 prompt`);
  }, FLOW_TIMEOUT);

  // ============================================================================
  // STEP 3: SETTING (With genre + character context)
  // VERIFY: Both genre and character names appear in prompt
  // ============================================================================

  it('Step 3: generates setting WITH genre + character context - VERIFIES injection', async () => {
    logLiveTestStart('Flow Step 3: Setting Generation');

    // PREREQUISITE
    expect(flow.has('genre')).toBe(true);
    expect(flow.count('characters')).toBeGreaterThan(0);

    const { createSettingUseCase } = await import(
      '@/usecases/ai-usecases/book-creator/create-setting.usecase'
    );

    const request = flow.buildRequest({
      prompt: 'Erstelle ein magisches Setting - ein Vulkan am Rande eines Zauberwaldes',
    });

    const result = await createSettingUseCase.execute(request);

    logLiveTestResult(result);

    // VALIDATE: Setting was generated
    expect(result.settings).toBeDefined();
    expect(result.settings.length).toBeGreaterThan(0);

    // ============================================================
    // CRITICAL: Verify BOTH contexts were injected
    // ============================================================
    const promptContainsGenre = result.usedPrompt.includes(generatedGenreName);
    const promptContainsCharacter = result.usedPrompt.includes(generatedCharacterName);

    console.log(`\n   🔍 CONTEXT INJECTION CHECK:`);
    console.log(`      Genre "${generatedGenreName}" in prompt: ${promptContainsGenre ? '✅ YES' : '❌ NO'}`);
    console.log(`      Character "${generatedCharacterName}" in prompt: ${promptContainsCharacter ? '✅ YES' : '❌ NO'}`);

    expect(result.usedPrompt).toContain(generatedGenreName);
    expect(result.usedPrompt).toContain(generatedCharacterName);

    // SELECT and STORE
    const selectedSetting = result.settings[0];
    generatedSettingName = selectedSetting.name;
    flow.selectSetting(selectedSetting);

    console.log(`   ✓ Selected Setting: "${generatedSettingName}"`);
  }, FLOW_TIMEOUT);

  // ============================================================================
  // STEP 4: AUDIENCE (With genre + character + setting context)
  // VERIFY: All three names appear in prompt
  // ============================================================================

  it('Step 4: generates audience WITH full context - VERIFIES injection', async () => {
    logLiveTestStart('Flow Step 4: Audience Generation');

    const { createAudienceUseCase } = await import(
      '@/usecases/ai-usecases/book-creator/create-audience.usecase'
    );

    const request = flow.buildRequest({
      prompt: 'Erstelle eine Zielgruppe für dieses Kinderbuch',
    });

    const result = await createAudienceUseCase.execute(request);

    logLiveTestResult(result);

    // VALIDATE
    expect(result.audiences).toBeDefined();
    expect(result.audiences.length).toBeGreaterThan(0);

    // ============================================================
    // CRITICAL: Verify ALL contexts were injected
    // ============================================================
    const promptContainsGenre = result.usedPrompt.includes(generatedGenreName);
    const promptContainsCharacter = result.usedPrompt.includes(generatedCharacterName);
    const promptContainsSetting = result.usedPrompt.includes(generatedSettingName);

    console.log(`\n   🔍 CONTEXT INJECTION CHECK:`);
    console.log(`      Genre "${generatedGenreName}": ${promptContainsGenre ? '✅' : '❌'}`);
    console.log(`      Character "${generatedCharacterName}": ${promptContainsCharacter ? '✅' : '❌'}`);
    console.log(`      Setting "${generatedSettingName}": ${promptContainsSetting ? '✅' : '❌'}`);

    expect(result.usedPrompt).toContain(generatedGenreName);
    expect(result.usedPrompt).toContain(generatedCharacterName);
    expect(result.usedPrompt).toContain(generatedSettingName);

    // SELECT
    const selectedAudience = result.audiences[0];
    flow.selectAudience({
      ageRange: selectedAudience.ageRange,
      interests: selectedAudience.interests,
      readingLevel: selectedAudience.intellectLevel,
    });

    console.log(`   ✓ Selected Audience: "${selectedAudience.name}"`);
  }, FLOW_TIMEOUT);

  // ============================================================================
  // STEP 8: PLOT (With full context including Character)
  // ============================================================================

  it('Step 8: generates plot WITH full context - VERIFIES injection', async () => {
    logLiveTestStart('Flow Step 8: Plot Generation');

    const { createPlotUseCase } = await import(
      '@/usecases/ai-usecases/book-creator/create-plot.usecase'
    );

    const request = flow.buildRequest({
      prompt: 'Erstelle einen Plot für das Kinderbuch',
    });

    const result = await createPlotUseCase.execute(request);

    logLiveTestResult(result);

    // VALIDATE
    expect(result.plots).toBeDefined();
    expect(result.plots.length).toBeGreaterThan(0);

    // ============================================================
    // CRITICAL: Verify contexts were injected
    // ============================================================
    const promptContainsGenre = result.usedPrompt.includes(generatedGenreName);
    const promptContainsCharacter = result.usedPrompt.includes(generatedCharacterName);

    console.log(`\n   🔍 CONTEXT INJECTION CHECK:`);
    console.log(`      Genre "${generatedGenreName}": ${promptContainsGenre ? '✅' : '❌'}`);
    console.log(`      Character "${generatedCharacterName}": ${promptContainsCharacter ? '✅' : '❌'}`);

    expect(result.usedPrompt).toContain(generatedGenreName);
    expect(result.usedPrompt).toContain(generatedCharacterName);

    // SELECT
    const selectedPlot = result.plots[0];
    flow.selectPlot({
      premise: selectedPlot.description,
      plotPoints: selectedPlot.keyMoments,
    });

    console.log(`   ✓ Selected Plot: "${selectedPlot.name}"`);
  }, FLOW_TIMEOUT);

  // ============================================================================
  // STEP 5: NARRATIVE (With full context)
  // Note: In actual wizard flow, Narrative is Step 5 (before Character)
  // ============================================================================

  it('Step 5: generates narrative WITH full context - VERIFIES injection', async () => {
    logLiveTestStart('Flow Step 5: Narrative Generation');

    const { createNarrativeUseCase } = await import(
      '@/usecases/ai-usecases/book-creator/create-narrative.usecase'
    );

    const request = flow.buildRequest({
      prompt: 'Erstelle eine passende Erzählstruktur',
    });

    const result = await createNarrativeUseCase.execute(request);

    logLiveTestResult(result);

    // VALIDATE
    expect(result.narratives).toBeDefined();
    expect(result.narratives.length).toBeGreaterThan(0);

    // ============================================================
    // CRITICAL: Verify contexts were injected
    // ============================================================
    const promptContainsGenre = result.usedPrompt.includes(generatedGenreName);
    const promptContainsCharacter = result.usedPrompt.includes(generatedCharacterName);

    console.log(`\n   🔍 CONTEXT INJECTION CHECK:`);
    console.log(`      Genre "${generatedGenreName}": ${promptContainsGenre ? '✅' : '❌'}`);
    console.log(`      Character "${generatedCharacterName}": ${promptContainsCharacter ? '✅' : '❌'}`);

    expect(result.usedPrompt).toContain(generatedGenreName);
    expect(result.usedPrompt).toContain(generatedCharacterName);

    // SELECT
    const selectedNarrative = result.narratives[0];
    flow.selectNarrative({
      perspective: selectedNarrative.perspective,
      tone: selectedNarrative.narrativeTechnique,
      style: selectedNarrative.temporalStructure,
    });

    console.log(`   ✓ Selected Narrative: "${selectedNarrative.name}"`);
  }, FLOW_TIMEOUT);

  // ============================================================================
  // FINAL: Summary of Context Injection Verification
  // ============================================================================

  it('Final: summary of context injection verification', () => {
    console.log('\n========================================');
    console.log('  FLOW COMPLETE - Context Injection Summary');
    console.log('========================================\n');

    console.log('   All context injection checks passed:');
    console.log(`   ✓ Genre "${generatedGenreName}" injected into Character, Setting, Audience, Plot, Narrative`);
    console.log(`   ✓ Character "${generatedCharacterName}" injected into Setting, Audience, Plot, Narrative`);
    console.log(`   ✓ Setting "${generatedSettingName}" injected into Audience`);
    console.log('\n   Book context accumulation verified!\n');

    // Final assertions
    expect(generatedGenreName).toBeDefined();
    expect(generatedCharacterName).toBeDefined();
    expect(generatedSettingName).toBeDefined();
  });
});

// ============================================================================
// CONTEXT ENRICHMENT VERIFICATION TEST (Isolated)
// ============================================================================

describe('Book Creator Context Enrichment (Verification)', () => {
  let flow: FlowTestContext;

  beforeAll(() => {
    validateLiveLLMEnvironment();
    flow = createFlowContext('de', 'Kinderbuch');
  });

  it('verifies prompt length increases with accumulated context', async () => {
    logLiveTestStart('Context Enrichment: Prompt Length Comparison');

    const { createCharacterUseCase } = await import(
      '@/usecases/ai-usecases/book-creator/create-character.usecase'
    );

    // FIRST: Generate character WITHOUT context
    const requestWithoutContext = flow.buildRequest({
      prompt: 'Erstelle einen Drachen-Charakter',
    });
    // Remove the scribomateBookData to simulate no context
    const bareRequest = {
      ...requestWithoutContext,
      scribomateBookData: undefined,
    };

    const resultWithoutContext = await createCharacterUseCase.execute(bareRequest as any);
    const promptWithoutContext = resultWithoutContext.usedPrompt;

    // NOW: Add genre context
    const testGenre = {
      name: 'Magisches Fantasy-Abenteuer',
      description: 'Epische Quests in magischen Welten mit mystischen Kreaturen',
      coreElements: ['Magie', 'Helden', 'Abenteuer', 'Freundschaft'],
    };
    flow.selectGenre(testGenre);

    // SECOND: Generate character WITH context
    const requestWithContext = flow.buildRequest({
      prompt: 'Erstelle einen Drachen-Charakter',
    });

    const resultWithContext = await createCharacterUseCase.execute(requestWithContext);
    const promptWithContext = resultWithContext.usedPrompt;

    // ============================================================
    // VERIFY: Prompt with context is longer AND contains genre
    // ============================================================
    console.log('\n   📊 PROMPT COMPARISON:');
    console.log(`      Without context: ${promptWithoutContext.length} chars`);
    console.log(`      With context: ${promptWithContext.length} chars`);
    console.log(`      Difference: +${promptWithContext.length - promptWithoutContext.length} chars`);

    const containsGenreName = promptWithContext.includes(testGenre.name);
    const containsCoreElement = testGenre.coreElements.some(el => promptWithContext.includes(el));

    console.log(`\n   🔍 CONTENT CHECK:`);
    console.log(`      Genre name "${testGenre.name}": ${containsGenreName ? '✅' : '❌'}`);
    console.log(`      Core elements present: ${containsCoreElement ? '✅' : '❌'}`);

    // Assertions
    expect(promptWithContext.length).toBeGreaterThan(promptWithoutContext.length);
    expect(promptWithContext).toContain(testGenre.name);
    expect(containsCoreElement).toBe(true);

    logLiveTestResult(resultWithContext);
  }, FLOW_TIMEOUT);
});
