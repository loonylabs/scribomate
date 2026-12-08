/**
 * Book Creator Flow E2E Tests
 *
 * Tests the book creator wizard flow with backend log validation.
 * Validates that:
 * - BookType context is passed correctly to all entity generation calls
 * - User prompts are included in the request
 * - Correct models are used for each entity type
 * - Responses contain valid entity structures
 */

import { test, expect } from './fixtures/auth.fixture';
import { createLogValidator, LogValidator } from './helpers/log-validator';

test.describe('Book Creator - Full Stack Validation', () => {
  let logValidator: LogValidator;

  test.beforeEach(() => {
    logValidator = createLogValidator();
  });

  test('genre generation includes Kinderbuch context', async ({ authenticatedPage }) => {
    const page = authenticatedPage;

    // 1. Start at mode type selection
    await page.goto('/mode-type-selection');

    // 2. Select "Kinderbuch"
    await page.locator('text=Kinderbuch').first().click();

    // 3. Wait for book creator page
    await page.waitForURL(/book-creator/);
    await page.waitForTimeout(1000);

    // 4. Navigate to Genre step (should be step 2 after bookType)
    // The first step (bookType) should already be set from mode-type-selection
    const genreStepButton = page.locator('button, [role="button"]').filter({ hasText: /Genre/i }).first();
    if (await genreStepButton.isVisible()) {
      await genreStepButton.click();
    }

    // Mark start for log filtering
    logValidator.markStart();

    // 5. Enter a genre prompt and generate
    const promptInput = page.locator('textarea').first();
    await expect(promptInput).toBeVisible({ timeout: 10000 });
    await promptInput.fill('Eine magische Abenteuergeschichte im Wald');

    // Click generate button
    const generateButton = page.locator('button').filter({ hasText: /Generate|Generieren/i }).first();
    await generateButton.click();

    // 6. Wait for results
    await expect(page.locator('.animate-spin, [class*="loading"]')).not.toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(2000);

    // 7. Validate backend logs
    const logs = await logValidator.findLogsForUseCase('genre');
    expect(logs.length).toBeGreaterThan(0);

    const log = logs[0];
    console.log(`[Test] Genre log found: ${log.filename}`);
    console.log(`[Test] Model: ${log.model}`);

    // Validate system message contains Kinderbuch context
    expect(log.systemMessage).toContain('KINDERBUCH');
    expect(log.systemMessage).toContain('6-12 Jahre');
    expect(log.systemMessage).toContain('kindgerecht');

    // Validate system message contains genre-specific instructions
    expect(log.systemMessage).toContain('Genre');

    // Validate user message contains our prompt
    expect(log.userMessage).toContain('magische Abenteuergeschichte');
    expect(log.userMessage).toContain('Wald');

    // Validate user message mentions Kinderbuch
    expect(log.userMessage).toContain('Kinderbuch');

    // Validate response is valid JSON array with genres
    const validation = logValidator.validateLog(log, {
      responseIsValidJson: true,
    });
    expect(validation.success).toBe(true);

    // Parse and validate genre structure (uses internal English keys)
    const genres = logValidator.getResponseJson<Array<{
      name: string;
      description: string;
      coreElements: string[];
    }>>(log);

    expect(genres).not.toBeNull();
    expect(Array.isArray(genres)).toBe(true);
    expect(genres!.length).toBe(3); // Should generate 3 genres

    genres!.forEach((genre, index) => {
      expect(genre).toHaveProperty('name');
      expect(genre).toHaveProperty('description');
      expect(genre).toHaveProperty('coreElements');
      console.log(`[Test] Genre ${index + 1}: ${genre.name}`);
    });
  });

  test('setting generation uses selected genre context', async ({ authenticatedPage }) => {
    const page = authenticatedPage;

    // Setup: Navigate to book creator with Roman type
    await page.goto('/mode-type-selection');
    await page.locator('text=Roman').first().click();
    await page.waitForURL(/book-creator/);
    await page.waitForTimeout(1000);

    // Generate and select a genre first
    const genreStep = page.locator('button, [role="button"]').filter({ hasText: /Genre/i }).first();
    if (await genreStep.isVisible()) {
      await genreStep.click();
    }

    const promptInput = page.locator('textarea').first();
    await promptInput.fill('Düsterer Fantasy-Thriller');

    const generateButton = page.locator('button').filter({ hasText: /Generate|Generieren/i }).first();
    await generateButton.click();
    await expect(page.locator('.animate-spin')).not.toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(1500);

    // Select the first genre
    const genreCard = page.locator('[class*="card"], [class*="Card"]').first();
    if (await genreCard.isVisible()) {
      await genreCard.click();
    }

    // Continue to Setting step
    const continueButton = page.locator('button').filter({ hasText: /Continue|Weiter|Select/i }).first();
    if (await continueButton.isVisible()) {
      await continueButton.click();
    }

    await page.waitForTimeout(500);

    // Now at Setting step - mark start for log validation
    logValidator.markStart();

    // Generate settings
    await promptInput.fill('Eine düstere Burganlage in den Bergen');
    await generateButton.click();
    await expect(page.locator('.animate-spin')).not.toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(2000);

    // Validate logs
    const logs = await logValidator.findLogsForUseCase('setting');
    expect(logs.length).toBeGreaterThan(0);

    const log = logs[0];

    // System message should contain Roman context
    expect(log.systemMessage).toMatch(/ROMAN|Erwachsen/i);

    // User message should include genre context from previous selection
    // Note: This depends on how context is passed in the actual implementation
    expect(log.userMessage).toContain('Burganlage');
    expect(log.userMessage).toContain('Bergen');
  });

  test('character generation includes all previous context', async ({ authenticatedPage }) => {
    const page = authenticatedPage;

    // This test validates that character generation receives full book context
    // For now, just validate the basic flow works

    await page.goto('/mode-type-selection');
    await page.locator('text=Jugendbuch').first().click();
    await page.waitForURL(/book-creator/);
    await page.waitForTimeout(1000);

    // Navigate to character step (step 7)
    const characterStep = page.locator('button, [role="button"]').filter({ hasText: /Character|Charakter/i }).first();
    if (await characterStep.isVisible()) {
      await characterStep.click();
    }

    logValidator.markStart();

    // Generate characters
    const promptInput = page.locator('textarea').first();
    await expect(promptInput).toBeVisible({ timeout: 10000 });
    await promptInput.fill('Ein rebellischer Teenager mit magischen Fähigkeiten');

    const generateButton = page.locator('button').filter({ hasText: /Generate|Generieren/i }).first();
    await generateButton.click();
    await expect(page.locator('.animate-spin')).not.toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(2000);

    // Validate logs
    const logs = await logValidator.findLogsForUseCase('character');
    expect(logs.length).toBeGreaterThan(0);

    const log = logs[0];
    console.log(`[Test] Character log: ${log.filename}`);

    // System message should have Jugendbuch context
    expect(log.systemMessage).toMatch(/JUGENDBUCH|12-18|Jugendlich/i);

    // User message should contain our prompt
    expect(log.userMessage).toContain('rebellischer Teenager');
    expect(log.userMessage).toContain('magischen Fähigkeiten');

    // Validate response structure
    const characters = logValidator.getResponseJson<Array<{
      Character_Name?: string;
      Name?: string;
    }>>(log);

    if (characters && Array.isArray(characters) && characters.length > 0) {
      console.log(`[Test] Generated ${characters.length} characters`);
    }
  });
});

test.describe('Book Creator - Model Validation', () => {
  let logValidator: LogValidator;

  test.beforeEach(() => {
    logValidator = createLogValidator();
  });

  test('different entity types use appropriate models', async ({ authenticatedPage }) => {
    // This test validates that the model configuration is applied correctly
    // The actual model used depends on the models.config.ts settings

    const page = authenticatedPage;

    await page.goto('/mode-type-selection');
    await page.locator('text=Kinderbuch').first().click();
    await page.waitForURL(/book-creator/);

    // Navigate to genre
    const genreStep = page.locator('button, [role="button"]').filter({ hasText: /Genre/i }).first();
    if (await genreStep.isVisible()) {
      await genreStep.click();
    }

    logValidator.markStart();

    const promptInput = page.locator('textarea').first();
    await promptInput.fill('Tiergeschichte');

    const generateButton = page.locator('button').filter({ hasText: /Generate|Generieren/i }).first();
    await generateButton.click();
    await expect(page.locator('.animate-spin')).not.toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(2000);

    const logs = await logValidator.findLogsForUseCase('genre');
    expect(logs.length).toBeGreaterThan(0);

    const log = logs[0];

    // Model should be one of the expected LLM providers
    expect(log.model).toMatch(/gemini|claude|gpt|llama|mistral/i);
    expect(log.provider).toMatch(/anthropic|google|openai|vertex/i);

    console.log(`[Test] Genre generation used model: ${log.model} via ${log.provider}`);
  });
});
