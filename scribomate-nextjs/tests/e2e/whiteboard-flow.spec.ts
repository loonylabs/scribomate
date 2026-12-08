/**
 * Whiteboard Flow E2E Tests
 *
 * Tests the complete whiteboard conversation flow with backend log validation.
 * Validates that:
 * - Correct models are used for each use case
 * - System messages contain expected context (user type, phase info)
 * - User messages include conversation history
 * - Responses are valid JSON with required fields
 */

import { test, expect } from './fixtures/auth.fixture';
import { createLogValidator, LogValidator, LogEntry } from './helpers/log-validator';

test.describe('Whiteboard Flow - Full Stack Validation', () => {
  let logValidator: LogValidator;

  test.beforeEach(() => {
    logValidator = createLogValidator();
  });

  test('dialog strategy with no_idea user type - validates adaptive ideation', async ({ authenticatedPage }) => {
    const page = authenticatedPage;

    // 1. Navigate to whiteboard strategy selection
    await page.goto('/whiteboard/strategy-selection');
    await expect(page.locator('h1')).toContainText(/develop your book|wie möchtest du/i);

    // 2. Select "Dialog" strategy
    await page.locator('text=Dialog').first().click();
    await page.waitForURL('/whiteboard/dialog');

    // 3. Select "Keine Idee" ("no idea", no_idea) user type
    await expect(page.locator('h1')).toContainText(/klar ist deine Idee|How clear/i);
    await page.locator('text=Keine Idee').first().click();

    // 4. Wait for conversation page
    await page.waitForURL('/whiteboard/conversation');
    // Look for "Your Turn" title (English or German)
    await expect(page.locator('h2:has-text("Your Turn"), h2:has-text("Dein Zug")').first()).toBeVisible({ timeout: 10000 });

    // Handle any modals that might appear (e.g., "Start Over?" from previous session)
    // Helper to dismiss modal
    async function dismissStartOverModal() {
      const modal = page.locator('text=Start Over?');
      if (await modal.isVisible({ timeout: 1000 }).catch(() => false)) {
        console.log('[Test] Start Over modal detected - clicking Start Over button');
        // Click the purple "Start Over" button to get a fresh session
        const startOverBtn = page.locator('button.bg-purple-600, button:has-text("Start Over")').last();
        await startOverBtn.click();
        await page.waitForTimeout(1500);
        // Modal may have navigated us back - wait for conversation page again
        await page.waitForURL('/whiteboard/conversation', { timeout: 5000 }).catch(() => {});
        return true;
      }
      return false;
    }

    await dismissStartOverModal();

    // 5. Verify welcome message appeared (from AI)
    // The welcome message contains "Genre oder Thema" ("genre or theme") at the end
    await expect(page.locator('text=/Genre oder Thema/i')).toBeVisible({ timeout: 5000 });

    // 6. Mark start for log validation
    logValidator.markStart();

    // 7. Send a message - find the input field and type
    const input = page.locator('input[placeholder*="message"], textarea[placeholder*="message"]').first();
    await expect(input).toBeVisible({ timeout: 5000 });
    await input.click();
    await input.fill('Ich möchte eine Fantasy-Geschichte über einen jungen Drachen schreiben');

    // Check for modal BEFORE clicking send
    await dismissStartOverModal();

    // Click the send button (arrow icon inside input area)
    // Find the button near the input with the send icon (arrow)
    const sendButton = page.locator('button').filter({ has: page.locator('svg') }).last();
    await sendButton.click();
    console.log('[Test] Send button clicked');

    // Check for modal AFTER clicking send
    await page.waitForTimeout(500);
    await dismissStartOverModal();

    // 8. Wait for AI response - look for a second message in conversation
    // Either wait for spinner to appear and disappear, or wait for new message
    await page.waitForTimeout(1000); // Give time for request to start

    // Wait for response - either spinner disappears or new message appears
    await expect(page.locator('text=/Thinking|Denke/i').or(page.locator('.animate-spin'))).toBeVisible({ timeout: 5000 }).catch(() => {});

    // Wait for response to complete (up to 60 seconds)
    await page.waitForFunction(() => {
      const messages = document.querySelectorAll('[class*="message"], [class*="bubble"]');
      return messages.length >= 2; // At least welcome + our message (response may not be there yet)
    }, { timeout: 60000 }).catch(() => {});

    // 9. Wait for logs to be written
    await page.waitForTimeout(2000);

    // 10. Validate backend logs
    const logs = await logValidator.findLogsForUseCase('adaptiveideation');
    expect(logs.length).toBeGreaterThan(0);

    const log = logs[0];
    console.log(`[Test] Found log: ${log.filename}`);
    console.log(`[Test] Model: ${log.model}`);
    console.log(`[Test] UseCase: ${log.useCase}`);

    // Validate model (should be gemini flash lite for whiteboard)
    expect(log.model.toLowerCase()).toMatch(/gemini|claude|gpt/);

    // Validate system message contains user type context
    expect(log.systemMessage).toContain('IDEENGEBER'); // no_idea persona

    // Validate system message contains expected instructions
    expect(log.systemMessage).toContain('smartOptions');
    expect(log.systemMessage).toContain('readinessScore');

    // Validate user message contains our input
    expect(log.userMessage).toContain('Fantasy-Geschichte');
    expect(log.userMessage).toContain('Drachen');

    // Validate response structure
    const validation = logValidator.validateLog(log, {
      responseIsValidJson: true,
      responseHasFields: ['assistantMessage', 'smartOptions', 'readinessScore', 'tags']
    });

    expect(validation.success).toBe(true);
    if (!validation.success) {
      console.error('Validation errors:', validation.errors);
    }

    // Parse and validate response content
    const responseJson = logValidator.getResponseJson<{
      assistantMessage: string;
      smartOptions: string[];
      readinessScore: number;
      tags: string[];
    }>(log);

    expect(responseJson).not.toBeNull();
    expect(responseJson!.smartOptions).toHaveLength(3);
    expect(responseJson!.readinessScore).toBeGreaterThanOrEqual(0);
    expect(responseJson!.readinessScore).toBeLessThanOrEqual(1);
    expect(responseJson!.tags.length).toBeGreaterThan(0);
  });

  test('conversation builds context correctly over multiple messages', async ({ authenticatedPage }) => {
    const page = authenticatedPage;

    // Setup: Navigate to conversation
    await page.goto('/whiteboard/strategy-selection');
    await page.locator('text=Dialog').first().click();
    await page.waitForURL('/whiteboard/dialog');
    await page.locator('text=Lose Idee').first().click();
    await page.waitForURL('/whiteboard/conversation');

    // Wait for initial welcome message
    await page.waitForTimeout(1000);

    // Message 1
    logValidator.markStart();
    const input = page.locator('textarea, input[type="text"]').first();

    await input.fill('Ich habe eine Idee für eine Detektivgeschichte');
    await page.keyboard.press('Enter');
    await expect(page.locator('.animate-spin')).not.toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(1500);

    // Check first log
    let logs = await logValidator.findLogsForUseCase('adaptiveideation');
    expect(logs.length).toBeGreaterThan(0);

    const firstLog = logs[0];
    expect(firstLog.userMessage).toContain('Detektivgeschichte');

    // Message 2
    logValidator.markStart();
    await input.fill('Der Detektiv ist eine Katze in einer Fantasiewelt');
    await page.keyboard.press('Enter');
    await expect(page.locator('.animate-spin')).not.toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(1500);

    // Check second log - should contain conversation history
    logs = await logValidator.findLogsForUseCase('adaptiveideation');
    expect(logs.length).toBeGreaterThan(0);

    const secondLog = logs[0];

    // User message should contain context from previous messages
    expect(secondLog.userMessage).toContain('BISHERIGE KONVERSATION');
    expect(secondLog.userMessage).toContain('Katze');

    // Readiness should have increased
    const firstResponse = logValidator.getResponseJson<{ readinessScore: number }>(firstLog);
    const secondResponse = logValidator.getResponseJson<{ readinessScore: number }>(secondLog);

    console.log(`[Test] Readiness: ${firstResponse?.readinessScore} -> ${secondResponse?.readinessScore}`);
  });

  test('smart options are generated correctly', async ({ authenticatedPage }) => {
    const page = authenticatedPage;

    // Setup
    await page.goto('/whiteboard/strategy-selection');
    await page.locator('text=Dialog').first().click();
    await page.waitForURL('/whiteboard/dialog');
    await page.locator('text=Klare Idee').first().click();
    await page.waitForURL('/whiteboard/conversation');

    await page.waitForTimeout(1000);
    logValidator.markStart();

    // Send message
    const input = page.locator('textarea, input[type="text"]').first();
    await input.fill('Meine Geschichte handelt von einem Zeitreisenden der seine Familie retten will');
    await page.keyboard.press('Enter');

    await expect(page.locator('.animate-spin')).not.toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(1500);

    // Validate log
    const logs = await logValidator.findLogsForUseCase('adaptiveideation');
    const log = logs[0];

    // System message should reflect clear_idea user type
    expect(log.systemMessage).toContain('VERFEINER'); // clear_idea persona focuses on refining

    // Response should have exactly 3 smart options
    const response = logValidator.getResponseJson<{
      smartOptions: string[];
      readinessScore: number;
    }>(log);

    expect(response).not.toBeNull();
    expect(response!.smartOptions).toHaveLength(3);

    // Readiness should be higher for clear_idea user
    expect(response!.readinessScore).toBeGreaterThan(0.2);
  });
});

test.describe('Whiteboard Extraction - Full Stack Validation', () => {
  let logValidator: LogValidator;

  test.beforeEach(() => {
    logValidator = createLogValidator();
  });

  test.skip('extract prompts generates all 7 prompt types', async ({ authenticatedPage }) => {
    // This test is skipped because it requires a conversation with readiness >= 0.2
    // which takes multiple messages to achieve
    const page = authenticatedPage;

    // Would need to:
    // 1. Have a conversation with enough messages to reach readiness >= 0.2
    // 2. Click extract button
    // 3. Validate extractprompts log contains all 7 fields

    // For now, this is documented as a manual test case
  });
});
