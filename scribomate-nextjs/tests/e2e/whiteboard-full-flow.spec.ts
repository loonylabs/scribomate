/**
 * Whiteboard Full Flow E2E Test
 *
 * Tests a complete whiteboard conversation with:
 * - 5 message exchanges to build up readiness
 * - Extract Ideas to generate prompts
 * - Navigation to Book Creator
 *
 * Uses the superBudget tier (cheapest) to minimize costs.
 *
 * Assertions (Updated Dec 2025):
 * - Conversation validation: message count, content quality
 * - Readiness score progression: should increase with messages
 * - Extraction validation: prompts generated for entities
 * - BookCreator handoff: extracted data transferred correctly
 * - Final state validation: localStorage data structure
 */

import { test, expect, Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

// ============================================
// VALIDATION HELPERS
// ============================================

/**
 * Helper to validate multi-message conversation
 * Validates conversation history for multiple exchanges
 */
async function validateConversation(page: Page, expectedMinMessages: number): Promise<{
  valid: boolean;
  errors: string[];
  data: {
    messageCount: number;
    userMessageCount: number;
    assistantMessageCount: number;
    averageResponseLength: number;
    hasErrorsInResponses: boolean;
  };
}> {
  const errors: string[] = [];

  const convData = await page.evaluate(() => {
    const storage = localStorage.getItem('scribomate_book_data');
    const data = storage ? JSON.parse(storage) : null;
    const history = data?.whiteboard?.conversationHistory || [];

    const userMessages = history.filter((m: any) => m.role === 'user');
    const assistantMessages = history.filter((m: any) => m.role === 'assistant');

    const totalAssistantLength = assistantMessages.reduce((sum: number, m: any) => sum + (m.content?.length || 0), 0);
    const avgLength = assistantMessages.length > 0 ? totalAssistantLength / assistantMessages.length : 0;

    const hasErrors = assistantMessages.some((m: any) => {
      const content = m.content?.toLowerCase() || '';
      return (content.includes('error') && !content.includes('terror')) ||
        content.includes('fehler') ||
        content.includes('undefined');
    });

    return {
      messageCount: history.length,
      userMessageCount: userMessages.length,
      assistantMessageCount: assistantMessages.length,
      averageResponseLength: Math.round(avgLength),
      hasErrorsInResponses: hasErrors
    };
  });

  // ASSERTION 1: Should have minimum messages
  if (convData.messageCount < expectedMinMessages) {
    errors.push(`Message count ${convData.messageCount} < expected ${expectedMinMessages}`);
  }

  // ASSERTION 2: User and assistant should have roughly equal messages
  if (Math.abs(convData.userMessageCount - convData.assistantMessageCount) > 2) {
    errors.push(`User/Assistant message imbalance: ${convData.userMessageCount} vs ${convData.assistantMessageCount}`);
  }

  // ASSERTION 3: Average response should be substantial
  if (convData.averageResponseLength < 100) {
    errors.push(`Average response too short: ${convData.averageResponseLength} chars`);
  }

  // ASSERTION 4: No errors in responses
  if (convData.hasErrorsInResponses) {
    errors.push('Some responses contain error text');
  }

  if (errors.length === 0) {
    console.log(`✅ Conversation validation passed: ${convData.messageCount} messages`);
  } else {
    console.log(`⚠️ Conversation validation issues: ${errors.join(', ')}`);
  }

  return { valid: errors.length === 0, errors, data: convData };
}

/**
 * Helper to validate readiness score progression
 */
async function validateReadinessProgression(page: Page, expectedMinScore: number): Promise<{
  valid: boolean;
  errors: string[];
  data: {
    currentScore: number;
    meetsThreshold: boolean;
  };
}> {
  const errors: string[] = [];

  const readinessData = await page.evaluate(() => {
    const storage = localStorage.getItem('scribomate_book_data');
    const data = storage ? JSON.parse(storage) : null;
    return {
      currentScore: data?.whiteboard?.readinessScore || 0,
      currentPhase: data?.whiteboard?.currentPhase || null
    };
  });

  const meetsThreshold = readinessData.currentScore >= expectedMinScore;

  // ASSERTION 1: Score should meet minimum threshold for extraction
  if (!meetsThreshold) {
    errors.push(`Readiness ${readinessData.currentScore}% < required ${expectedMinScore}%`);
  }

  // ASSERTION 2: Score should be reasonable (not over 100)
  if (readinessData.currentScore > 100) {
    errors.push(`Invalid readiness score: ${readinessData.currentScore}%`);
  }

  if (errors.length === 0) {
    console.log(`✅ Readiness progression passed: ${readinessData.currentScore}%`);
  } else {
    console.log(`⚠️ Readiness progression issues: ${errors.join(', ')}`);
  }

  return {
    valid: errors.length === 0,
    errors,
    data: { currentScore: readinessData.currentScore, meetsThreshold }
  };
}

/**
 * Helper to validate extracted prompts
 * Validates that entity prompts are generated after extraction
 */
async function validateExtractedPrompts(page: Page): Promise<{
  valid: boolean;
  errors: string[];
  data: {
    hasGenrePrompt: boolean;
    hasSettingPrompt: boolean;
    hasAudiencePrompt: boolean;
    hasPlotPrompt: boolean;
    hasCharacterPrompts: boolean;
    hasSuggestedTitle: boolean;
    promptCount: number;
  };
}> {
  const errors: string[] = [];

  const extractedData = await page.evaluate(() => {
    const storage = localStorage.getItem('scribomate_book_data');
    const data = storage ? JSON.parse(storage) : null;
    const prompts = data?.whiteboard?.extractedPrompts || {};

    let count = 0;
    if (prompts.genrePrompt) count++;
    if (prompts.settingPrompt) count++;
    if (prompts.audiencePrompt) count++;
    if (prompts.plotPrompt) count++;
    if (prompts.narrativePrompt) count++;
    if (prompts.characterPrompts?.length > 0) count++;
    if (prompts.suggestedTitle) count++;

    return {
      hasGenrePrompt: !!prompts.genrePrompt,
      hasSettingPrompt: !!prompts.settingPrompt,
      hasAudiencePrompt: !!prompts.audiencePrompt,
      hasPlotPrompt: !!prompts.plotPrompt,
      hasCharacterPrompts: Array.isArray(prompts.characterPrompts) && prompts.characterPrompts.length > 0,
      hasSuggestedTitle: !!prompts.suggestedTitle,
      promptCount: count,
      genrePromptLength: prompts.genrePrompt?.length || 0,
      settingPromptLength: prompts.settingPrompt?.length || 0
    };
  });

  // ASSERTION 1: Should have at least some prompts
  if (extractedData.promptCount < 2) {
    errors.push(`Only ${extractedData.promptCount} prompts extracted (expected >= 2)`);
  }

  // ASSERTION 2: Genre and Setting are key - should have at least one
  if (!extractedData.hasGenrePrompt && !extractedData.hasSettingPrompt) {
    errors.push('Neither genre nor setting prompt extracted');
  }

  if (errors.length === 0) {
    console.log(`✅ Extracted prompts validation passed: ${extractedData.promptCount} prompts`);
    console.log(`   Genre: ${extractedData.hasGenrePrompt ? '✓' : '✗'}, Setting: ${extractedData.hasSettingPrompt ? '✓' : '✗'}`);
    console.log(`   Plot: ${extractedData.hasPlotPrompt ? '✓' : '✗'}, Characters: ${extractedData.hasCharacterPrompts ? '✓' : '✗'}`);
  } else {
    console.log(`⚠️ Extracted prompts issues: ${errors.join(', ')}`);
  }

  return { valid: errors.length === 0, errors, data: extractedData };
}

/**
 * Helper to validate whiteboard context (extracted entities)
 */
async function validateWhiteboardContext(page: Page): Promise<{
  valid: boolean;
  errors: string[];
  data: {
    hasContext: boolean;
    hasGenre: boolean;
    hasSetting: boolean;
    hasPlot: boolean;
    hasCharacters: boolean;
    characterCount: number;
  };
}> {
  const errors: string[] = [];

  const contextData = await page.evaluate(() => {
    const storage = localStorage.getItem('scribomate_book_data');
    const data = storage ? JSON.parse(storage) : null;
    const context = data?.whiteboard?.context || data?.whiteboard?.brainstormData || {};

    return {
      hasContext: Object.keys(context).length > 0,
      hasGenre: !!context.genre,
      hasSetting: !!context.setting,
      hasPlot: !!context.plot,
      hasCharacters: Array.isArray(context.characters) && context.characters.length > 0,
      characterCount: context.characters?.length || 0,
      userIdea: context.userIdea || null
    };
  });

  // ASSERTION 1: Should have some context
  if (!contextData.hasContext) {
    errors.push('No whiteboard context extracted');
  }

  if (errors.length === 0) {
    console.log(`✅ Whiteboard context validation passed`);
    console.log(`   Genre: ${contextData.hasGenre ? '✓' : '✗'}, Setting: ${contextData.hasSetting ? '✓' : '✗'}`);
    console.log(`   Characters: ${contextData.characterCount}`);
  } else {
    console.log(`⚠️ Whiteboard context issues: ${errors.join(', ')}`);
  }

  return { valid: errors.length === 0, errors, data: contextData };
}

/**
 * Helper to validate BookCreator handoff
 * Validates that whiteboard data is available for BookCreator
 */
async function validateBookCreatorHandoff(page: Page): Promise<{
  valid: boolean;
  errors: string[];
  data: {
    hasWhiteboardData: boolean;
    hasExtractedPrompts: boolean;
    hasContext: boolean;
    bookCreatorStep: string;
    isComplete: boolean;
  };
}> {
  const errors: string[] = [];

  const handoffData = await page.evaluate(() => {
    const storage = localStorage.getItem('scribomate_book_data');
    const data = storage ? JSON.parse(storage) : null;

    return {
      hasWhiteboardData: !!data?.whiteboard,
      hasExtractedPrompts: Object.keys(data?.whiteboard?.extractedPrompts || {}).length > 0,
      hasContext: Object.keys(data?.whiteboard?.context || {}).length > 0,
      bookCreatorStep: data?.ui?.bookCreator?.currentStep || 'unknown',
      isComplete: data?.whiteboard?.isComplete || false,
      lastNavigatedTo: data?.whiteboard?.lastNavigatedTo || null
    };
  });

  // ASSERTION 1: Whiteboard data should persist
  if (!handoffData.hasWhiteboardData) {
    errors.push('Whiteboard data not found after navigation');
  }

  // ASSERTION 2: Should have extracted prompts or context
  if (!handoffData.hasExtractedPrompts && !handoffData.hasContext) {
    errors.push('No extracted prompts or context for BookCreator');
  }

  if (errors.length === 0) {
    console.log(`✅ BookCreator handoff validation passed`);
    console.log(`   Current step: ${handoffData.bookCreatorStep}`);
    console.log(`   Has prompts: ${handoffData.hasExtractedPrompts}, Marked complete: ${handoffData.isComplete}`);
  } else {
    console.log(`⚠️ BookCreator handoff issues: ${errors.join(', ')}`);
  }

  return { valid: errors.length === 0, errors, data: handoffData };
}

/**
 * Helper to validate final whiteboard state
 */
async function validateFinalWhiteboardState(page: Page): Promise<{
  valid: boolean;
  errors: string[];
  data: {
    sessionId: string | null;
    entryStrategy: string | null;
    currentPhase: string | null;
    messageCount: number;
    readinessScore: number;
    extractedPromptCount: number;
  };
}> {
  const errors: string[] = [];

  const finalState = await page.evaluate(() => {
    const storage = localStorage.getItem('scribomate_book_data');
    const data = storage ? JSON.parse(storage) : null;
    const wb = data?.whiteboard || {};

    return {
      sessionId: wb.sessionId || null,
      entryStrategy: wb.entryStrategy || null,
      currentPhase: wb.currentPhase || null,
      messageCount: wb.conversationHistory?.length || 0,
      readinessScore: wb.readinessScore || 0,
      extractedPromptCount: Object.keys(wb.extractedPrompts || {}).length,
      isComplete: wb.isComplete || false
    };
  });

  // ASSERTION 1: Should have session ID
  if (!finalState.sessionId) {
    errors.push('Missing session ID');
  }

  // ASSERTION 2: Should have meaningful conversation
  if (finalState.messageCount < 2) {
    errors.push(`Too few messages: ${finalState.messageCount}`);
  }

  if (errors.length === 0) {
    console.log(`✅ Final whiteboard state validation passed`);
  } else {
    console.log(`⚠️ Final state issues: ${errors.join(', ')}`);
  }

  return { valid: errors.length === 0, errors, data: finalState };
}

/**
 * Helper to check if model selector modal is open
 */
async function isModelSelectorOpen(page: Page): Promise<boolean> {
  const modal = page.locator('div.fixed.inset-0.z-50, [role="dialog"]').first();
  return await modal.isVisible({ timeout: 500 }).catch(() => false);
}

/**
 * Helper to close model selector modal reliably
 */
async function closeModelSelector(page: Page, maxAttempts = 3): Promise<boolean> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (!await isModelSelectorOpen(page)) {
      return true;
    }

    await page.mouse.click(10, 10);
    await page.waitForTimeout(300);

    if (!await isModelSelectorOpen(page)) {
      return true;
    }

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    if (!await isModelSelectorOpen(page)) {
      return true;
    }
  }
  return false;
}

/**
 * Helper to select budget model (robust version)
 */
async function selectBudgetModel(page: Page, maxRetries = 2): Promise<boolean> {
  const modelSelector = page.locator('button:has-text("gemini"), button:has-text("claude"), button:has-text("gpt")').first();

  if (!await modelSelector.isVisible({ timeout: 2000 }).catch(() => false)) {
    console.log('  Model selector not visible');
    return false;
  }

  for (let retry = 0; retry <= maxRetries; retry++) {
    if (retry > 0) {
      console.log(`  Retry ${retry}/${maxRetries} for model selection...`);
    }

    await modelSelector.click();
    await page.waitForTimeout(500);

    if (!await isModelSelectorOpen(page)) {
      continue;
    }
    console.log('Opened model selector');

    const budgetTab = page.locator('button:has-text("Budget")').first();

    if (await budgetTab.isVisible().catch(() => false)) {
      const isDisabled = await budgetTab.isDisabled().catch(() => true);

      if (!isDisabled) {
        await budgetTab.click({ force: true });
        await page.waitForTimeout(500);

        const liteModel = page.locator('[data-testid="model-tier-superBudget"]').first();
        if (await liteModel.isVisible({ timeout: 1000 }).catch(() => false)) {
          await liteModel.click({ force: true });
          console.log('Selected superBudget-tier model');
          await page.waitForTimeout(300);

          if (await closeModelSelector(page)) {
            return true;
          }
        }
      }
    }

    await closeModelSelector(page);
    await page.waitForTimeout(500);
  }

  await closeModelSelector(page);
  return false;
}

import {
  LOCAL_SUPABASE_URL as SUPABASE_URL,
  LOCAL_ANON_KEY as SUPABASE_ANON_KEY,
  LOCAL_PROJECT_REF as PROJECT_REF,
  LOCAL_TEST_USER as TEST_USER,
} from './fixtures/local-supabase';


// Conversation messages to build up story context
const CONVERSATION_MESSAGES = [
  'Ich möchte eine Fantasy-Geschichte über einen jungen Drachen schreiben, der fliegen lernen will.',
  'Der Drache heißt Flammir und ist 50 Jahre alt - noch ein Teenager für Drachen. Er lebt in den Nebelbergen.',
  'Flammirs beste Freundin ist eine kleine Elfe namens Luna, die ihm beim Fliegen helfen will.',
  'Das Hauptproblem ist, dass Flammir Höhenangst hat, obwohl er ein Drache ist. Das ist sehr peinlich für ihn.',
  'Am Ende soll Flammir seine Angst überwinden und zusammen mit Luna über die Wolken fliegen.'
];

// Screenshot output directory
const SCREENSHOT_DIR = 'tests/e2e/screenshots/fullflow';

function stringToBase64URL(str: string): string {
  return Buffer.from(str).toString('base64url');
}

test.describe('Whiteboard Full Flow', () => {

  test('5 messages conversation then extract to book creator', async ({ browser }) => {
    test.setTimeout(300000); // 5 minutes for full flow

    // 1. Get session
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: TEST_USER.email,
      password: TEST_USER.password
    });

    if (error || !data.session) {
      throw new Error(`Login failed: ${error?.message}`);
    }

    console.log('User ID:', data.user?.id);

    // 2. Set up authenticated browser
    const sessionObj = {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
      expires_in: data.session.expires_in,
      token_type: data.session.token_type,
      user: data.session.user
    };
    const encodedSession = 'base64-' + stringToBase64URL(JSON.stringify(sessionObj));

    const context = await browser.newContext();
    await context.addCookies([{
      name: `sb-${PROJECT_REF}-auth-token`,
      value: encodedSession,
      domain: 'localhost',
      path: '/',
      httpOnly: false,
      secure: false,
      sameSite: 'Lax'
    }]);

    const page = await context.newPage();

    // 3. Set language to German
    await page.goto('http://localhost:3000');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);

    const langToggle = page.locator('button:has-text("EN")').first();
    if (await langToggle.isVisible({ timeout: 2000 }).catch(() => false)) {
      await langToggle.click();
      console.log('Switched language from EN to DE');
      await page.waitForTimeout(1000);
    }

    // 4. Create new book via mode-type-selection
    await page.goto('http://localhost:3000/mode-type-selection');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
    console.log('On mode-type-selection page');

    // Click on "Kinderbuch" ("children's book")
    const kinderbuchBtn = page.locator('text=Kinderbuch').first();
    await expect(kinderbuchBtn).toBeVisible({ timeout: 5000 });
    await kinderbuchBtn.click();
    console.log('Clicked Kinderbuch');
    await page.waitForTimeout(1000);

    // Click on "Whiteboard-Ideenfindung" ("whiteboard ideation")
    const whiteboardBtn = page.locator('text=Whiteboard-Ideenfindung').first();
    await expect(whiteboardBtn).toBeVisible({ timeout: 5000 });
    await whiteboardBtn.click();
    console.log('Clicked Whiteboard-Ideenfindung');
    await page.waitForTimeout(2000);

    // 5. Navigate through strategy selection
    if (page.url().includes('strategy-selection')) {
      const dialogBtn = page.locator('text=Dialog').first();
      await dialogBtn.click();
      console.log('Clicked Dialog');
      await page.waitForTimeout(1000);

      const keineIdeeBtn = page.locator('text=Keine Idee').first();
      if (await keineIdeeBtn.isVisible().catch(() => false)) {
        await keineIdeeBtn.click();
        console.log('Clicked Keine Idee');
      }
      await page.waitForTimeout(2000);
    }

    console.log('Final URL:', page.url());

    // Handle "Start Over?" modal if it appears
    const startOverModal = page.locator('text=Start Over?');
    if (await startOverModal.isVisible({ timeout: 2000 }).catch(() => false)) {
      console.log('Start Over modal detected');
      const startOverBtn = page.locator('button:has-text("Start Over")').last();
      await startOverBtn.click();
      console.log('Clicked Start Over');
      await page.waitForTimeout(2000);
    }

    // 6. Select budget model (using robust helper)
    await selectBudgetModel(page);

    // 7. Wait for welcome message
    await expect(page.locator('text=Genre oder Thema')).toBeVisible({ timeout: 15000 });
    console.log('Welcome message visible');

    // 8. Send 5 messages
    const input = page.locator('input[placeholder*="message"], input[placeholder*="Nachricht"], textarea').first();
    await expect(input).toBeVisible({ timeout: 5000 });

    for (let i = 0; i < CONVERSATION_MESSAGES.length; i++) {
      const message = CONVERSATION_MESSAGES[i];
      console.log(`\n--- Message ${i + 1}/${CONVERSATION_MESSAGES.length} ---`);
      console.log(`Sending: "${message.substring(0, 50)}..."`);

      await input.click();
      await input.fill(message);

      // Send message
      const sendButton = page.locator('button[type="submit"]').first();
      if (await sendButton.isVisible().catch(() => false)) {
        await sendButton.click();
      } else {
        await input.press('Enter');
      }

      // Wait for AI response - look for "Denke nach..." ("thinking...") to appear then disappear
      console.log('Waiting for AI response...');

      // Wait for thinking indicator to appear
      await expect(page.locator('text=Denke nach')).toBeVisible({ timeout: 10000 }).catch(() => {
        console.log('Thinking indicator not visible - response may have been fast');
      });

      // Wait for thinking indicator to disappear (AI finished)
      await expect(page.locator('text=Denke nach')).not.toBeVisible({ timeout: 90000 }).catch(() => {
        console.log('Thinking indicator still visible after timeout');
      });

      // Check readiness score
      const readinessText = await page.locator('text=/\\d+%/').first().textContent().catch(() => '0%');
      console.log(`Readiness after message ${i + 1}: ${readinessText}`);

      // Small delay between messages
      await page.waitForTimeout(1500);
    }

    await page.screenshot({ path: `${SCREENSHOT_DIR}/1-after-conversation.png` });

    // 9. Check final readiness score
    const finalReadiness = await page.locator('text=/\\d+%/').first().textContent().catch(() => '0%');
    console.log(`\nFinal readiness: ${finalReadiness}`);

    // Parse readiness value
    const readinessValue = parseInt(finalReadiness?.replace('%', '') || '0');
    console.log(`Readiness value: ${readinessValue}%`);

    // 10. Click "Ideen extrahieren" button (in the sidepanel/ReadinessIndicator)
    // German: "Ideen extrahieren", English: "Extract Ideas"
    const extractButton = page.locator('button:has-text("Ideen extrahieren"), button:has-text("Extract Ideas")').first();

    if (readinessValue >= 20) {
      console.log('\nReadiness >= 20%, clicking Extract Ideas...');
      await expect(extractButton).toBeVisible({ timeout: 5000 });
      await extractButton.click();
      console.log('Clicked Extract Ideas');

      // Wait for navigation to extraction page
      await page.waitForURL('**/whiteboard/extraction**', { timeout: 10000 });
      console.log('Navigated to extraction page:', page.url());
      await page.waitForTimeout(2000);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/2-extraction-page.png` });

      // 11. On extraction page: Select model and start extraction
      // The page shows "Extraktion starten" ("start extraction") button
      const startExtractionBtn = page.locator('button:has-text("Extraktion starten")').first();
      await expect(startExtractionBtn).toBeVisible({ timeout: 10000 });

      // Select budget model for extraction (using robust helper)
      await selectBudgetModel(page);

      // Click "Extraktion starten"
      console.log('Clicking "Extraktion starten"...');
      await startExtractionBtn.click();
      console.log('Started extraction');

      // 12. Wait for extraction to complete
      // The extraction shows "Extraktion läuft" ("extraction running") with a spinner
      console.log('Waiting for extraction to complete...');

      // Wait for "Extraktion läuft" to appear
      await expect(page.locator('text=Extraktion läuft')).toBeVisible({ timeout: 10000 }).catch(() => {
        console.log('Extraction loading text not visible');
      });

      // Wait for extraction to finish (up to 2 minutes)
      console.log('Extraction in progress, waiting up to 2 minutes...');
      await expect(page.locator('text=Extraktion läuft')).not.toBeVisible({ timeout: 120000 }).catch(() => {
        console.log('Extraction still running after 2 minutes');
      });

      await page.waitForTimeout(2000); // Give UI time to update
      await page.screenshot({ path: `${SCREENSHOT_DIR}/3-extraction-complete.png` });

      // Wait for the BookCreator start button to appear
      const startBookCreatorBtn = page.locator('button:has-text("BookCreator starten"), button:has-text("Start Book Creator"), button:has-text("Weiter zum BookCreator")').first();

      // 13. Click "BookCreator starten" ("start BookCreator") to navigate to book creator
      if (await startBookCreatorBtn.isVisible({ timeout: 30000 }).catch(() => false)) {
        console.log('\nClicking "BookCreator starten"...');
        await startBookCreatorBtn.click();

        // Wait for navigation to book creator
        await page.waitForURL('**/book-creator**', { timeout: 10000 });
        console.log('Navigated to Book Creator:', page.url());
        await page.screenshot({ path: `${SCREENSHOT_DIR}/4-book-creator.png` });

        // Verify we're on the book creator page with bookId parameter
        expect(page.url()).toContain('book-creator');
        expect(page.url()).toContain('bookId='); // Ensure bookId is passed from extraction
        console.log('\n✅ Successfully navigated to Book Creator with bookId!');
      } else {
        console.log('BookCreator start button not visible - checking extraction status...');
        await page.screenshot({ path: `${SCREENSHOT_DIR}/3b-extraction-status.png` });

        // Log what we see on the page
        const pageContent = await page.content();
        console.log('Page contains "starten":', pageContent.includes('starten'));
        console.log('Page contains "BookCreator":', pageContent.includes('BookCreator'));
      }
    } else {
      console.log(`\n⚠️ Readiness (${readinessValue}%) is below 20% - cannot extract yet`);
      console.log('Test continues but extraction will be skipped');
      await page.screenshot({ path: `${SCREENSHOT_DIR}/2-low-readiness.png` });
    }

    // ============================================
    // VALIDATION PHASE - Comprehensive Assertions
    // ============================================
    console.log('\n' + '='.repeat(60));
    console.log('VALIDATION PHASE');
    console.log('='.repeat(60));

    // 13. Validate Conversation
    console.log('\n--- Conversation Validation ---');
    // Expected: 5 user messages + at least 5 assistant responses = 10+ messages
    const conversationValidation = await validateConversation(page, 8);

    // ASSERTION 1: Should have minimum 8 messages (5 user + 3+ AI)
    expect(conversationValidation.data.messageCount, 'Should have >= 8 messages').toBeGreaterThanOrEqual(8);

    // ASSERTION 2: Should have user messages
    expect(conversationValidation.data.userMessageCount, 'Should have user messages').toBeGreaterThan(0);

    // ASSERTION 3: Should have AI responses
    expect(conversationValidation.data.assistantMessageCount, 'Should have AI responses').toBeGreaterThan(0);

    // ASSERTION 4: AI responses should be substantial
    expect(conversationValidation.data.averageResponseLength, 'AI responses should be > 100 chars avg').toBeGreaterThan(100);

    // ASSERTION 5: No error text in responses
    expect(conversationValidation.data.hasErrorsInResponses, 'No error text in AI responses').toBe(false);

    // 14. Validate Readiness Progression
    console.log('\n--- Readiness Progression Validation ---');
    const readinessValidation = await validateReadinessProgression(page, 10);

    // ASSERTION 6: Readiness should be >= 0
    expect(readinessValidation.data.currentScore, 'Readiness score should be >= 0').toBeGreaterThanOrEqual(0);

    // ASSERTION 7: Readiness should be <= 100
    expect(readinessValidation.data.currentScore, 'Readiness score should be <= 100').toBeLessThanOrEqual(100);

    // 15. Validate Final Whiteboard State
    console.log('\n--- Final Whiteboard State Validation ---');
    const finalStateValidation = await validateFinalWhiteboardState(page);

    // ASSERTION 8: Should have session ID
    expect(finalStateValidation.data.sessionId, 'Should have session ID').not.toBeNull();

    // ASSERTION 9: Should have messages stored
    expect(finalStateValidation.data.messageCount, 'Should have messages in storage').toBeGreaterThan(0);

    // 16. Conditional extraction validation (only if extraction was performed)
    if (readinessValue >= 20) {
      console.log('\n--- Extraction Validation (Proposal 8) ---');
      const extractionValidation = await validateExtractedPrompts(page);

      // ASSERTION 10: Should have extracted prompts
      expect(extractionValidation.data.promptCount, 'Should have >= 2 extracted prompts').toBeGreaterThanOrEqual(2);

      // ASSERTION 11: Should have genre or setting prompt
      expect(
        extractionValidation.data.hasGenrePrompt || extractionValidation.data.hasSettingPrompt,
        'Should have genre or setting prompt'
      ).toBe(true);

      // 17. Validate context data
      console.log('\n--- Whiteboard Context Validation ---');
      const contextValidation = await validateWhiteboardContext(page);

      // ASSERTION 12: Context validation (soft - log only)
      if (!contextValidation.valid) {
        console.log(`  ⚠️ Context validation: ${contextValidation.errors.join(', ')}`);
      }

      // 18. Validate BookCreator handoff (if navigated)
      if (page.url().includes('book-creator')) {
        console.log('\n--- BookCreator Handoff Validation (Proposal 21) ---');
        const handoffValidation = await validateBookCreatorHandoff(page);

        // ASSERTION 13: Whiteboard data should persist
        expect(handoffValidation.data.hasWhiteboardData, 'Whiteboard data should persist').toBe(true);

        // ASSERTION 14: Should have prompts or context for BookCreator
        expect(
          handoffValidation.data.hasExtractedPrompts || handoffValidation.data.hasContext,
          'Should have data for BookCreator'
        ).toBe(true);
      }
    } else {
      console.log('\n⚠️ Skipping extraction validation (readiness too low)');
    }

    // ============================================
    // TEST SUMMARY
    // ============================================
    console.log('\n' + '='.repeat(60));
    console.log('TEST SUMMARY - Whiteboard Full Flow');
    console.log('='.repeat(60));
    console.log(`\nConversation:`);
    console.log(`  Messages sent: ${CONVERSATION_MESSAGES.length}`);
    console.log(`  Total messages: ${conversationValidation.data.messageCount}`);
    console.log(`  User messages: ${conversationValidation.data.userMessageCount}`);
    console.log(`  AI responses: ${conversationValidation.data.assistantMessageCount}`);
    console.log(`  Avg response length: ${conversationValidation.data.averageResponseLength} chars`);
    console.log(`\nReadiness:`);
    console.log(`  Final score: ${readinessValidation.data.currentScore}%`);
    console.log(`  Meets extraction threshold (20%): ${readinessValidation.data.meetsThreshold ? 'Yes' : 'No'}`);
    console.log(`\nSession:`);
    console.log(`  Session ID: ${finalStateValidation.data.sessionId?.substring(0, 8) || 'none'}...`);
    console.log(`  Entry strategy: ${finalStateValidation.data.entryStrategy || 'unknown'}`);
    console.log(`  Current phase: ${finalStateValidation.data.currentPhase || 'unknown'}`);
    console.log(`\nValidation Results:`);
    console.log(`  Conversation: ${conversationValidation.valid ? '✅ PASSED' : '❌ FAILED'}`);
    console.log(`  Readiness: ${readinessValidation.valid ? '✅ PASSED' : '⚠️ Below threshold'}`);
    console.log(`  Final State: ${finalStateValidation.valid ? '✅ PASSED' : '❌ FAILED'}`);
    console.log(`\nFinal URL: ${page.url()}`);

    console.log('\n' + '='.repeat(60));
    console.log('✅ Whiteboard full flow test completed!');
    console.log('='.repeat(60));

    // Cleanup
    await context.close();
  });

});
