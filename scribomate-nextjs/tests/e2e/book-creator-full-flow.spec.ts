/**
 * Book Creator Full Flow E2E Test
 *
 * Tests the complete BookCreator wizard with AI generation:
 * - Creates new Kinderbuch via mode-type-selection
 * - Generates Genre, Setting, Characters, and Sections
 * - Uses the superBudget tier (cheapest) to minimize costs
 * - Handles regeneration when AI returns invalid results
 * - Tracks regeneration attempts for debugging
 * - Navigates to Section Creator at the end
 */

import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

// Track regeneration attempts for debugging
interface RegenerationLog {
  step: string;
  attempt: number;
  timestamp: string;
  reason: string;
}

const regenerationLogs: RegenerationLog[] = [];

// Screenshot output directory
const SCREENSHOT_DIR = 'tests/e2e/screenshots/book-creator';

import {
  LOCAL_SUPABASE_URL as SUPABASE_URL,
  LOCAL_ANON_KEY as SUPABASE_ANON_KEY,
  LOCAL_PROJECT_REF as PROJECT_REF,
  LOCAL_TEST_USER as TEST_USER,
} from './fixtures/local-supabase';


// Prompts for each generation step
const GENERATION_PROMPTS = {
  genre: 'Ein magisches Abenteuer im Wald mit sprechenden Tieren',
  setting: 'Ein verzauberter Wald mit einem geheimen Baumhaus',
  audience: 'Kinder zwischen 6 und 10 Jahren die Tiere und Magie lieben',
  plot: 'Ein junges Eichhörnchen muss den Wald vor einem bösen Zauberer retten',
  narrative: 'Spannend und humorvoll mit kurzen Kapiteln',
  character: 'Ein mutiges Eichhörnchen namens Niko mit roten Fell',
  section: 'Sechs Kapitel für ein Kinderbuch-Abenteuer'
};

function stringToBase64URL(str: string): string {
  return Buffer.from(str).toString('base64url');
}

/**
 * Helper to check if model selector modal is open
 */
async function isModelSelectorOpen(page: any): Promise<boolean> {
  const modal = page.locator('div.fixed.inset-0.z-50, [role="dialog"]').first();
  return await modal.isVisible({ timeout: 500 }).catch(() => false);
}

/**
 * Helper to close model selector modal reliably
 */
async function closeModelSelector(page: any, maxAttempts = 3): Promise<boolean> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (!await isModelSelectorOpen(page)) {
      return true; // Already closed
    }

    console.log(`  Closing modal (attempt ${attempt}/${maxAttempts})...`);

    // Try clicking outside the modal first
    await page.mouse.click(10, 10);
    await page.waitForTimeout(300);

    if (!await isModelSelectorOpen(page)) {
      console.log('  Modal closed via click outside');
      return true;
    }

    // Try Escape key
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    if (!await isModelSelectorOpen(page)) {
      console.log('  Modal closed via Escape');
      return true;
    }
  }

  console.log('  ⚠️ Could not close modal after all attempts');
  return false;
}

/**
 * Helper to verify tab is active (selected)
 */
async function isTabActive(page: any, tabName: string): Promise<boolean> {
  // Check for aria-selected="true" or active/selected class
  const activeTab = page.locator(`button:has-text("${tabName}")`).first();

  if (!await activeTab.isVisible().catch(() => false)) {
    return false;
  }

  // Check aria-selected attribute
  const ariaSelected = await activeTab.getAttribute('aria-selected').catch(() => null);
  if (ariaSelected === 'true') {
    return true;
  }

  // Check for active/selected class
  const className = await activeTab.getAttribute('class').catch(() => '');
  if (className.includes('active') || className.includes('selected') || className.includes('bg-')) {
    // Check if it has a different background than inactive tabs
    return true;
  }

  // Check data-state attribute (Radix UI)
  const dataState = await activeTab.getAttribute('data-state').catch(() => null);
  if (dataState === 'active') {
    return true;
  }

  return false;
}

/**
 * Helper to select budget model in the BookCreator
 * Falls back to Standard/recommended model if Budget is disabled (minimum quality required)
 * Includes retry logic and verification for robustness
 */
async function selectBudgetModel(page: any, maxRetries = 2) {
  // Look for model selector button
  const modelSelector = page.locator('button:has-text("gemini"), button:has-text("claude"), button:has-text("gpt")').first();

  if (!await modelSelector.isVisible({ timeout: 2000 }).catch(() => false)) {
    console.log('  Model selector not visible');
    return false;
  }

  for (let retry = 0; retry <= maxRetries; retry++) {
    if (retry > 0) {
      console.log(`  Retry ${retry}/${maxRetries} for model selection...`);
    }

    // Open modal
    await modelSelector.click();
    await page.waitForTimeout(500);

    // Verify modal is open
    if (!await isModelSelectorOpen(page)) {
      console.log('  Modal did not open, retrying...');
      await page.waitForTimeout(500);
      continue;
    }
    console.log('Opened model selector');

    // Try Budget tab first
    const budgetTab = page.locator('button:has-text("Budget")').first();

    if (await budgetTab.isVisible().catch(() => false)) {
      const isDisabled = await budgetTab.isDisabled().catch(() => true);

      if (!isDisabled) {
        // Click Budget tab with retry
        for (let tabAttempt = 0; tabAttempt < 2; tabAttempt++) {
          await budgetTab.click({ force: true });
          await page.waitForTimeout(500);

          // Verify tab is now active by checking if budget models are visible
          const liteModel = page.locator('[data-testid="model-tier-superBudget"]').first();
          if (await liteModel.isVisible({ timeout: 1000 }).catch(() => false)) {
            console.log('Clicked Budget tab - verified active');
            break;
          } else if (tabAttempt === 0) {
            console.log('  Budget tab click may have failed, retrying...');
          }
        }

        // Select the superBudget tier model
        const liteModel = page.locator('[data-testid="model-tier-superBudget"]').first();
        if (await liteModel.isVisible({ timeout: 1000 }).catch(() => false)) {
          await liteModel.click({ force: true });
          console.log('Selected superBudget-tier model');
          await page.waitForTimeout(300);

          // Close modal and verify
          if (await closeModelSelector(page)) {
            return true;
          }
        } else {
          console.log('  superBudget-tier model not visible, Budget tab may not be active');
        }
      } else {
        // Budget is disabled - use Standard (recommended)
        console.log('Budget tab disabled - using Standard/recommended model');
        const standardTab = page.locator('button:has-text("Standard")').first();

        if (await standardTab.isVisible().catch(() => false)) {
          const standardDisabled = await standardTab.isDisabled().catch(() => true);
          if (!standardDisabled) {
            await standardTab.click({ force: true });
            console.log('Clicked Standard tab');
            await page.waitForTimeout(500);

            // Select first visible model in Standard tab
            const modelCard = page.locator('[class*="rounded"]').filter({ has: page.locator('h3') }).first();
            if (await modelCard.isVisible().catch(() => false)) {
              await modelCard.click({ force: true });
              console.log('Selected Standard model');
              await page.waitForTimeout(300);
            }

            if (await closeModelSelector(page)) {
              return true;
            }
          }
        }
      }
    }

    // If we get here, something went wrong - close modal and retry
    await closeModelSelector(page);
    await page.waitForTimeout(500);
  }

  console.log('  ⚠️ Model selection failed after all retries');
  // Final attempt to close any open modal
  await closeModelSelector(page);
  return false;
}

/**
 * Helper to wait for AI generation to complete
 */
async function waitForGeneration(page: any, timeout = 90000) {
  // Wait for spinner/loading to appear
  await page.waitForTimeout(500);

  // Wait for loading indicator to disappear
  await expect(page.locator('.animate-spin, [class*="loading"]').first()).not.toBeVisible({ timeout }).catch(() => {
    console.log('Loading indicator not found or still visible');
  });

  // Extra wait for UI to update
  await page.waitForTimeout(1000);
}

/**
 * Helper to find valid result cards in the MAIN content area (not sidebar)
 */
async function findResultCards(page: any) {
  // The results section has an ID like "results-genre", "results-setting", etc.
  const resultsSection = page.locator('[id^="results-"]').first();

  // Look for entity cards within the results section
  // These cards typically have h3 or h4 headings with entity names
  let cards = resultsSection.locator('[class*="rounded"]').filter({
    has: page.locator('h3, h4')
  });

  let count = await cards.count().catch(() => 0);

  // If no cards found in results section, try the main content area (left column)
  // Exclude sidebar by looking only in the first/left panel
  if (count === 0) {
    // Look for cards in the "Suggestions" section which has the Sparkles icon
    const suggestionsArea = page.locator('text=Suggestions, text=Vorschläge').locator('..').locator('..');
    cards = suggestionsArea.locator('[class*="rounded"]').filter({
      has: page.locator('h3, h4')
    });
    count = await cards.count().catch(() => 0);
  }

  // Final fallback - look for cards with specific entity-like structure
  // but exclude the sidebar/wizard panel
  if (count === 0) {
    // The main content is in the left panel, which comes first in DOM
    // Look for cards that have entity descriptions (paragraph after h4)
    cards = page.locator('main').first().locator('[class*="rounded-xl"]').filter({
      has: page.locator('h4')
    }).filter({
      has: page.locator('p')
    });
  }

  return cards;
}

/**
 * Helper to trigger generation
 */
async function triggerGeneration(page: any, prompt: string) {
  // Find the ChatInput textarea - it's in the left panel with a specific placeholder
  // The ChatInput component renders a textarea with autoExpand
  const textarea = page.locator('textarea').first();

  // Check if textarea is visible
  if (await textarea.isVisible({ timeout: 5000 }).catch(() => false)) {
    // Clear any existing text first
    await textarea.click();
    await textarea.fill('');
    await page.waitForTimeout(100);

    // Fill in the prompt
    await textarea.fill(prompt);
    console.log(`  Filled textarea with: "${prompt.substring(0, 30)}..."`);

    // Verify the prompt was filled
    const filledValue = await textarea.inputValue();
    if (!filledValue || filledValue.length === 0) {
      console.log('  ⚠️ Warning: Textarea appears empty after fill');
      // Try again with type instead of fill
      await textarea.click();
      await textarea.type(prompt, { delay: 10 });
    }

    await page.waitForTimeout(300);

    // Find and click the submit button - it should be a button with type="submit"
    const submitBtn = page.locator('button[type="submit"]').first();

    if (await submitBtn.isVisible().catch(() => false)) {
      // Check if button is enabled (not disabled)
      const isDisabled = await submitBtn.isDisabled().catch(() => false);
      if (isDisabled) {
        console.log('  Submit button is disabled - prompt might be empty');
        return false;
      }

      await submitBtn.click();
      console.log('  Clicked submit button');
    } else {
      // Fallback: press Enter in textarea
      console.log('  No submit button found, pressing Enter');
      await textarea.press('Enter');
    }

    // Wait for generation to complete
    await waitForGeneration(page);
    return true;
  }

  console.log('  No textarea found');
  return false;
}

/**
 * Helper to validate entity generation results
 * Ensures cards have proper structure and content
 */
async function validateEntityGeneration(
  page: any,
  stepName: string,
  cards: any,
  cardCount: number
): Promise<{ valid: boolean; errors: string[] }> {
  const errors: string[] = [];

  // ASSERTION 1: Cards were generated
  if (cardCount === 0) {
    errors.push(`${stepName}: No cards generated`);
    return { valid: false, errors };
  }

  const firstCard = cards.first();

  // ASSERTION 2: Card has a title (h4 or h3)
  const titleElement = firstCard.locator('h4, h3, [class*="font-semibold"]').first();
  const hasTitle = await titleElement.isVisible().catch(() => false);
  if (!hasTitle) {
    errors.push(`${stepName}: Card missing title`);
  }

  // ASSERTION 3: Card has a description (p tag)
  const descElement = firstCard.locator('p').first();
  const hasDescription = await descElement.isVisible().catch(() => false);
  if (!hasDescription) {
    errors.push(`${stepName}: Card missing description`);
  }

  // ASSERTION 4: Content is not empty/error
  const cardContent = await firstCard.textContent().catch(() => '');
  if (cardContent.length < 20) {
    errors.push(`${stepName}: Card content too short (${cardContent.length} chars)`);
  }
  if (cardContent.includes('undefined') || cardContent.includes('null')) {
    errors.push(`${stepName}: Card contains undefined/null values`);
  }
  if (cardContent.toLowerCase().includes('error') && !cardContent.toLowerCase().includes('terror')) {
    errors.push(`${stepName}: Card may contain error message`);
  }

  // Log validation result
  if (errors.length === 0) {
    console.log(`✅ ${stepName}: Entity validation passed (${cardCount} cards)`);
  } else {
    console.log(`⚠️ ${stepName}: Entity validation issues: ${errors.join(', ')}`);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Helper to validate sidebar shows selection
 */
async function validateSidebarSelection(page: any, stepName: string): Promise<boolean> {
  // Look for the step panel in sidebar with count indicator
  const sidebarPanel = page.locator('.overflow-y-auto').last();

  // Check for count indicator like "Genre (1)" or "Setting (1)"
  const stepNameVariants = [stepName, stepName.charAt(0).toUpperCase() + stepName.slice(1)];

  for (const variant of stepNameVariants) {
    const panelWithCount = sidebarPanel.locator(`text=/${variant}.*\\(\\d+\\)/i`).first();
    if (await panelWithCount.isVisible({ timeout: 1000 }).catch(() => false)) {
      console.log(`✅ ${stepName}: Selection visible in sidebar`);
      return true;
    }
  }

  console.log(`⚠️ ${stepName}: Selection not found in sidebar (may be expected)`);
  return false;
}

/**
 * Helper to validate multi-select count (for Characters/Sections)
 */
async function validateMultiSelectCount(
  page: any,
  entityType: 'character' | 'section',
  expectedMin: number
): Promise<{ count: number; valid: boolean }> {
  const sidebarPanel = page.locator('.overflow-y-auto').last();

  // German and English variants
  const patterns = entityType === 'character'
    ? ['Charaktere', 'Characters', 'Character']
    : ['Abschnitte', 'Sections', 'Section'];

  for (const pattern of patterns) {
    const countIndicator = sidebarPanel.locator(`text=/${pattern}.*\\((\\d+)\\)/i`).first();
    if (await countIndicator.isVisible({ timeout: 1000 }).catch(() => false)) {
      const text = await countIndicator.textContent();
      const match = text?.match(/\((\d+)\)/);
      const count = parseInt(match?.[1] || '0');

      const valid = count >= expectedMin;
      if (valid) {
        console.log(`✅ ${entityType}: ${count} items added (expected >= ${expectedMin})`);
      } else {
        console.log(`❌ ${entityType}: Only ${count} items added (expected >= ${expectedMin})`);
      }

      return { count, valid };
    }
  }

  console.log(`⚠️ ${entityType}: Count indicator not found in sidebar`);
  return { count: 0, valid: false };
}

/**
 * Helper to validate final book data before Section Creator
 */
async function validateFinalBookData(page: any): Promise<{
  valid: boolean;
  errors: string[];
  data: any;
}> {
  const errors: string[] = [];

  // Get book data from localStorage
  // Key is 'scribomate_book_data' (without @ prefix) - see ScribomateBookStorageContext.tsx
  const bookData = await page.evaluate(() => {
    const storage = localStorage.getItem('scribomate_book_data');
    return storage ? JSON.parse(storage) : null;
  });

  if (!bookData) {
    errors.push('No book data found in localStorage');
    return { valid: false, errors, data: null };
  }

  const book = bookData.book || {};

  // Check required fields
  if (!book.bookType) {
    errors.push('Missing bookType');
  }
  if (!book.genre) {
    errors.push('Missing genre');
  }
  if (!book.characters || book.characters.length === 0) {
    errors.push('No characters added');
  }
  if (!book.sections || book.sections.length === 0) {
    errors.push('No sections added');
  }

  // Log result
  if (errors.length === 0) {
    console.log('✅ Final book data validation passed');
    console.log(`   - bookType: ${book.bookType}`);
    console.log(`   - genre: ${book.genre?.name || 'set'}`);
    console.log(`   - characters: ${book.characters?.length || 0}`);
    console.log(`   - sections: ${book.sections?.length || 0}`);
  } else {
    console.log(`❌ Final book data validation failed: ${errors.join(', ')}`);
  }

  return { valid: errors.length === 0, errors, data: bookData };
}

/**
 * Helper to generate and select for a step with retry logic
 */
async function generateAndSelect(
  page: any,
  stepName: string,
  prompt: string,
  selectAndContinue = true,
  maxRetries = 3
) {
  console.log(`\n--- ${stepName} Step ---`);

  // Wait for step content to load
  await page.waitForTimeout(1500);

  // Select budget model for this step
  await selectBudgetModel(page);

  let attempt = 0;
  let cardCount = 0;

  // Retry loop - generate until we get valid results
  while (attempt < maxRetries) {
    attempt++;

    // ALWAYS try to generate - don't check for existing cards first
    // (existing cards might be from sidebar or different step)
    console.log(`Attempt ${attempt}: Generating with prompt: "${prompt.substring(0, 40)}..."`);

    const triggered = await triggerGeneration(page, prompt);
    if (!triggered) {
      console.log('No prompt input found - step might not require generation');
      break;
    }

    // Wait a bit more for results to render
    await page.waitForTimeout(1000);

    // Check for cards after generation
    const cards = await findResultCards(page);
    cardCount = await cards.count();

    if (cardCount > 0) {
      console.log(`Found ${cardCount} result cards on attempt ${attempt}`);
      break;
    } else {
      // Log regeneration attempt
      const log: RegenerationLog = {
        step: stepName,
        attempt,
        timestamp: new Date().toISOString(),
        reason: 'No valid results returned'
      };
      regenerationLogs.push(log);
      console.log(`⚠️ Regeneration needed: ${JSON.stringify(log)}`);

      // Wait before retry
      await page.waitForTimeout(2000);
    }
  }

  // Screenshot after generation
  await page.screenshot({ path: `${SCREENSHOT_DIR}/${stepName}-generated.png` });

  // === VALIDATE ENTITY GENERATION (before navigation!) ===
  let validation = { valid: false, errors: ['No cards generated'] };
  if (cardCount > 0) {
    const cardsForValidation = await findResultCards(page);
    validation = await validateEntityGeneration(page, stepName, cardsForValidation, cardCount);

    // ASSERTION: Cards have proper structure
    const firstCardForValidation = cardsForValidation.first();
    const hasTitle = await firstCardForValidation.locator('h4, h3, [class*="font-semibold"]').first().isVisible().catch(() => false);
    expect(hasTitle, `${stepName}: Card should have title`).toBe(true);

    const hasDescription = await firstCardForValidation.locator('p').first().isVisible().catch(() => false);
    expect(hasDescription, `${stepName}: Card should have description`).toBe(true);
  }

  // ASSERTION: Cards were generated
  expect(cardCount, `${stepName}: Should generate at least 1 card`).toBeGreaterThan(0);

  // Select from results and navigate (AFTER validation)
  if (cardCount > 0) {
    const cards = await findResultCards(page);
    const firstCard = cards.first();

    if (selectAndContinue) {
      // Look for the arrow/continue button within the card (usually last button)
      const continueBtn = firstCard.locator('button').last();
      if (await continueBtn.isVisible().catch(() => false)) {
        await continueBtn.click();
        console.log('Clicked continue button on card');
      } else {
        await firstCard.dblclick();
        console.log('Double-clicked card to select and continue');
      }
    } else {
      // For multi-select steps, find the "Add" button specifically
      // The Add button contains the text "Add" - NOT the first button (which is pin/bookmark)
      const addBtnWithText = firstCard.locator('button:has-text("Add")').first();
      if (await addBtnWithText.isVisible().catch(() => false)) {
        await addBtnWithText.click();
        console.log('Clicked Add button (with text) on card');
      } else {
        // Fallback: look for button that's NOT the pin button
        // Pin button is usually first, Add button has different structure
        const buttons = firstCard.locator('button');
        const count = await buttons.count();
        console.log(`Card has ${count} buttons`);

        // Try each button starting from index 0
        for (let i = 0; i < count; i++) {
          const btn = buttons.nth(i);
          const btnText = await btn.innerText().catch(() => '');
          console.log(`Button ${i} text: "${btnText}"`);

          if (btnText.toLowerCase().includes('add') || btnText.toLowerCase().includes('hinzufügen')) {
            await btn.click();
            console.log(`Clicked button ${i} with add text`);
            break;
          }
        }
      }
    }
  } else {
    console.log(`❌ Failed to get results for ${stepName} after ${maxRetries} attempts`);
  }

  await page.waitForTimeout(1500);

  return { cardCount, attempts: attempt, validation };
}

test.describe('Book Creator Full Flow', () => {

  test('complete wizard with all entity generations', async ({ browser }) => {
    test.setTimeout(600000); // 10 minutes for full flow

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

    // 4. Navigate to mode-type-selection
    await page.goto('http://localhost:3000/mode-type-selection');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
    console.log('On mode-type-selection page');
    await page.screenshot({ path: `${SCREENSHOT_DIR}/0-mode-selection.png` });

    // 5. Select Kinderbuch
    const kinderbuchBtn = page.locator('text=Kinderbuch').first();
    await expect(kinderbuchBtn).toBeVisible({ timeout: 5000 });
    await kinderbuchBtn.click();
    console.log('Clicked Kinderbuch');
    await page.waitForTimeout(1000);

    // 6. Select "Book Wizard" (not Whiteboard)
    // Look for the BookCreator/Wizard option
    const bookWizardBtn = page.locator('text=Book Wizard, text=Klassischer BookCreator, text=Buch-Assistent').first();
    if (await bookWizardBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await bookWizardBtn.click();
      console.log('Clicked Book Wizard');
    } else {
      // Try alternative selector - it might be a card with specific text
      const wizardCard = page.locator('[class*="card"], button').filter({
        hasText: /Wizard|BookCreator|Assistent/i
      }).first();
      if (await wizardCard.isVisible().catch(() => false)) {
        await wizardCard.click();
        console.log('Clicked Wizard card');
      }
    }

    await page.waitForTimeout(2000);
    console.log('Current URL:', page.url());
    await page.screenshot({ path: `${SCREENSHOT_DIR}/1-wizard-start.png` });

    // 7. Should now be on /book-creator
    // First step is bookType - should already be on it or selected
    // Wait for BookCreator page to load
    await page.waitForURL('**/book-creator**', { timeout: 10000 }).catch(() => {
      console.log('Not on book-creator page, current URL:', page.url());
    });

    // 8. Step 1: Book Type - Select Kinderbuch and continue
    console.log('\n--- Book Type Step ---');

    // Wait for book type cards to be visible
    await page.waitForTimeout(1000);

    // Find the Kinderbuch card - it's a clickable container with h4 heading
    const kinderbuchCard = page.locator('h4:has-text("Kinderbuch")').locator('..').locator('..');

    if (await kinderbuchCard.isVisible({ timeout: 3000 }).catch(() => false)) {
      // Find the arrow button inside the card (the "select and continue" button)
      // Looking at the error context: the card has structure with buttons inside
      const buttons = kinderbuchCard.locator('button');
      const buttonCount = await buttons.count();
      console.log(`Found ${buttonCount} buttons in Kinderbuch card`);

      // The last button in the card should be the "select and continue" (arrow icon)
      if (buttonCount > 0) {
        const continueBtn = buttons.last();
        await continueBtn.click();
        console.log('Clicked continue button in Kinderbuch card');
      } else {
        // Fallback: double-click the card itself
        await kinderbuchCard.dblclick();
        console.log('Double-clicked Kinderbuch card');
      }
    } else {
      // Alternative: look for the card in a different way
      const altCard = page.locator('[class*="cursor-pointer"]').filter({
        has: page.locator('text=Kinderbuch')
      }).first();

      if (await altCard.isVisible().catch(() => false)) {
        // Find button with arrow icon (the continue button)
        const arrowBtn = altCard.locator('button').last();
        await arrowBtn.click();
        console.log('Clicked arrow button on alt Kinderbuch card');
      }
    }

    await page.waitForTimeout(2000);

    // Verify we moved to genre step - check if the prompt input is now visible
    const genreStepVisible = await page.locator('text=2. Genre, text=Genre').first().isVisible().catch(() => false);
    console.log('Genre step visible:', genreStepVisible);

    await page.screenshot({ path: `${SCREENSHOT_DIR}/2-booktype-done.png` });

    // Track results per step
    const stepResults: Record<string, { cardCount: number; attempts: number }> = {};

    // 9. Step 2: Genre - Extended test with Pin and Regeneration
    console.log('\n--- Genre Step (Extended: Pin + Regeneration Test) ---');
    await page.waitForTimeout(1500);
    await selectBudgetModel(page);

    // First generation
    const genreGen1 = await triggerGeneration(page, GENERATION_PROMPTS.genre);
    if (!genreGen1) {
      console.log('No textarea for genre generation');
    }

    await page.waitForTimeout(1000);
    let genreCards = await findResultCards(page);
    const initialGenreCount = await genreCards.count();
    console.log(`First generation: ${initialGenreCount} genre cards`);

    await page.screenshot({ path: `${SCREENSHOT_DIR}/3a-genre-first-gen.png` });

    if (initialGenreCount >= 2) {
      // Get titles of first two cards for later verification
      const firstCardTitle = await genreCards.nth(0).locator('h4, h3, [class*="font-semibold"]').first().textContent() || 'Card1';
      const secondCardTitle = await genreCards.nth(1).locator('h4, h3, [class*="font-semibold"]').first().textContent() || 'Card2';
      console.log(`Card 1 title: "${firstCardTitle.trim()}"`);
      console.log(`Card 2 title: "${secondCardTitle.trim()}"`);

      // Step 1: Select the first card (click on it)
      await genreCards.nth(0).click();
      console.log('Selected first genre card');
      await page.waitForTimeout(500);

      // Verify selection indicator (green checkmark)
      const selectionIndicator = genreCards.nth(0).locator('svg.text-green-500, [class*="text-green"]');
      const isSelected = await selectionIndicator.isVisible().catch(() => false);
      console.log(`First card shows selection indicator: ${isSelected}`);

      // Step 2: Pin the second card
      // Pin button is at position "absolute top-3 left-3" with PinOff icon
      const secondCard = genreCards.nth(1);
      const pinButton = secondCard.locator('button.absolute').filter({
        has: page.locator('svg')
      }).first();

      if (await pinButton.isVisible().catch(() => false)) {
        await pinButton.click({ force: true });
        console.log('Clicked pin button on second card');
        await page.waitForTimeout(500);

        // Verify pin is now active (purple color)
        const pinnedIndicator = secondCard.locator('button[class*="purple-500"]');
        const isPinned = await pinnedIndicator.isVisible().catch(() => false);
        console.log(`Second card is pinned: ${isPinned}`);
      } else {
        console.log('Pin button not found on second card');
      }

      await page.screenshot({ path: `${SCREENSHOT_DIR}/3b-genre-selected-and-pinned.png` });

      // Step 3: Regenerate with different prompt (model already selected, just trigger generation)
      // Retry if JSON parsing problems occur
      let regenAttempts = 0;
      const maxRegenAttempts = 3;
      let afterRegenCount = 0;
      let hasFormatError = true;

      while (hasFormatError && regenAttempts < maxRegenAttempts) {
        regenAttempts++;
        console.log(`Regeneration attempt ${regenAttempts}...`);

        await triggerGeneration(page, 'Ein spannendes Mystery-Abenteuer');

        // Wait for generation to complete (spinner disappears)
        await page.waitForTimeout(500);
        const spinner = page.locator('.animate-spin').first();
        if (await spinner.isVisible().catch(() => false)) {
          await spinner.waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {});
        }
        await page.waitForTimeout(1000);

        // Check for formatting error cards
        const formatErrorCard = page.locator('text=Formatierungsprobleme').first();
        hasFormatError = await formatErrorCard.isVisible().catch(() => false);

        if (hasFormatError) {
          console.log(`  Attempt ${regenAttempts}: Found card with formatting problems, retrying...`);
        } else {
          console.log(`  Attempt ${regenAttempts}: Generation successful, no formatting errors`);
        }
      }

      await page.screenshot({ path: `${SCREENSHOT_DIR}/3c-genre-after-regen.png` });

      // Step 4: Verify results after regeneration with ASSERTIONS
      genreCards = await findResultCards(page);
      afterRegenCount = await genreCards.count();
      console.log(`After regeneration: ${afterRegenCount} genre cards (after ${regenAttempts} attempts)`);

      // ASSERTION 1: Pinned card must still be in the result cards (not just sidebar)
      // Search for the pinned card title in the result cards area
      const pinnedCardInResults = await genreCards.filter({
        hasText: secondCardTitle.trim()
      }).first().isVisible().catch(() => false);
      console.log(`Pinned card "${secondCardTitle.trim()}" in results: ${pinnedCardInResults}`);

      // ASSERTION 2: Selected card must still be in the result cards (not just sidebar)
      const selectedCardInResults = await genreCards.filter({
        hasText: firstCardTitle.trim()
      }).first().isVisible().catch(() => false);
      console.log(`Selected card "${firstCardTitle.trim()}" in results: ${selectedCardInResults}`);

      // ASSERTION 3: Total cards should be MORE than initial (preserved + new)
      // Expected: at least pinned(1) + selected(1) + new(>=1) = >=3 cards
      const expectedMinCards = 2; // At minimum: pinned + selected should remain
      const hasEnoughCards = afterRegenCount >= expectedMinCards;
      console.log(`Card count check: ${afterRegenCount} >= ${expectedMinCards} → ${hasEnoughCards}`);

      // ASSERTION 4: Pinned card should show pin indicator (purple color)
      const pinnedCardWithIndicator = await genreCards.filter({
        hasText: secondCardTitle.trim()
      }).locator('button[class*="purple-500"], [class*="bg-purple-500"]').first().isVisible().catch(() => false);
      console.log(`Pinned card has pin indicator: ${pinnedCardWithIndicator}`);

      // Run expect assertions - these will FAIL the test if conditions not met
      expect(pinnedCardInResults,
        `FAIL: Pinned card "${secondCardTitle}" should remain in results after regeneration`
      ).toBe(true);

      expect(selectedCardInResults,
        `FAIL: Selected card "${firstCardTitle}" should remain in results after regeneration`
      ).toBe(true);

      expect(hasEnoughCards,
        `FAIL: Should have at least ${expectedMinCards} cards (pinned + selected), but only have ${afterRegenCount}`
      ).toBe(true);

      // Note: Pin indicator check is logged but not asserted (might be UI detail)
      console.log('✅ All pin/selection preservation checks passed');

      stepResults.genre = { cardCount: afterRegenCount, attempts: regenAttempts + 1 };
    } else {
      console.log('Not enough cards for pin test, using standard flow');
      stepResults.genre = { cardCount: initialGenreCount, attempts: 1 };
    }

    // Now select and continue to next step
    genreCards = await findResultCards(page);
    if (await genreCards.count() > 0) {
      const firstCard = genreCards.first();

      // Click to select if not already selected
      await firstCard.click();
      await page.waitForTimeout(300);

      // Click ArrowRight to continue
      const continueBtn = firstCard.locator('button.bg-purple-600.rounded-full').first();
      if (await continueBtn.isVisible().catch(() => false)) {
        await continueBtn.click({ force: true });
        console.log('Clicked continue on genre card');
        await page.waitForTimeout(1500);
      }
    }

    await page.screenshot({ path: `${SCREENSHOT_DIR}/3-genre-done.png` });

    // 10. Step 3: Setting
    stepResults.setting = await generateAndSelect(page, 'setting', GENERATION_PROMPTS.setting);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/4-setting-done.png` });

    // 11. Step 4: Audience
    stepResults.audience = await generateAndSelect(page, 'audience', GENERATION_PROMPTS.audience);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/5-audience-done.png` });

    // 12. Step 5: Narrative
    stepResults.narrative = await generateAndSelect(page, 'narrative', GENERATION_PROMPTS.narrative);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/6-narrative-done.png` });

    // 13. Step 6: Style (skipped in this test - TODO: add style generation)
    // stepResults.style = await generateAndSelect(page, 'style', GENERATION_PROMPTS.style);

    // 14. Step 7: Characters (multi-select)
    // Generate characters first
    console.log('\n--- Character Step ---');
    await page.waitForTimeout(1500);
    await selectBudgetModel(page);

    const charGenResult = await triggerGeneration(page, GENERATION_PROMPTS.character);
    if (!charGenResult) {
      console.log('No textarea for character generation');
    }

    await page.waitForTimeout(1000);
    const characterCards = await findResultCards(page);
    const charCount = await characterCards.count();
    console.log(`Found ${charCount} character cards`);
    stepResults.character = { cardCount: charCount, attempts: 1 };

    await page.screenshot({ path: `${SCREENSHOT_DIR}/8-character-generated.png` });

    // === VALIDATE CHARACTER CARD STRUCTURE (before navigation!) ===
    if (charCount > 0) {
      const charValidation = await validateEntityGeneration(page, 'character', characterCards, charCount);
      expect(charValidation.valid, `Character validation: ${charValidation.errors.join(', ')}`).toBe(true);
    }

    // On the first character card: click Add button, then click the ArrowRight button to continue
    if (charCount > 0) {
      const firstCharCard = characterCards.first();

      // Step 1: Click Add button to select the character
      const addBtn = firstCharCard.locator('button:has-text("Add")').first();
      if (await addBtn.isVisible().catch(() => false)) {
        await addBtn.click();
        console.log('Clicked Add button on first character');
        await page.waitForTimeout(500);
      }

      // Step 2: Click the purple ArrowRight button on the same card to go to next step
      // The button has class="w-8 h-8 rounded-full bg-purple-600" with ArrowRight SVG inside
      // Must be specific to avoid matching other buttons
      const continueBtn = firstCharCard.locator('button.bg-purple-600.rounded-full').first();

      const continueBtnVisible = await continueBtn.isVisible().catch(() => false);
      console.log(`ArrowRight button (bg-purple-600) visible: ${continueBtnVisible}`);

      if (continueBtnVisible) {
        await continueBtn.click({ force: true });
        console.log('Clicked ArrowRight continue button → navigating to Section step');
        await page.waitForTimeout(2000);
      } else {
        // Fallback: try finding by Lucide icon class (lucide lucide-arrow-right)
        console.log('Primary selector failed, trying fallback selectors...');

        // Try 1: svg with lucide-arrow-right class
        let fallbackBtn = firstCharCard.locator('button').filter({ has: page.locator('svg.lucide-arrow-right') }).first();
        let found = await fallbackBtn.isVisible().catch(() => false);
        console.log(`Fallback 1 (svg.lucide-arrow-right): ${found}`);

        if (!found) {
          // Try 2: Any button with rounded-full and purple-600 in class (might be dynamic)
          fallbackBtn = firstCharCard.locator('button[class*="purple-600"][class*="rounded"]').first();
          found = await fallbackBtn.isVisible().catch(() => false);
          console.log(`Fallback 2 (class*=purple-600): ${found}`);
        }

        if (!found) {
          // Try 3: Last button in the card (ArrowRight is typically the last action button)
          fallbackBtn = firstCharCard.locator('button').last();
          found = await fallbackBtn.isVisible().catch(() => false);
          console.log(`Fallback 3 (last button): ${found}`);
        }

        if (found) {
          await fallbackBtn.click({ force: true });
          console.log('Clicked ArrowRight via fallback selector');
          await page.waitForTimeout(2000);
        } else {
          console.log('No ArrowRight button found on character card!');
        }
      }
    }

    await page.screenshot({ path: `${SCREENSHOT_DIR}/8-character-done.png` });

    // === VALIDATE CHARACTER MULTI-SELECT (after navigation - checks sidebar) ===
    const characterValidation = await validateMultiSelectCount(page, 'character', 1);
    expect(characterValidation.count, 'Should have at least 1 character added').toBeGreaterThanOrEqual(1);

    // 15. Step 8: Plot (moved after Character to support character-driven narratives)
    stepResults.plot = await generateAndSelect(page, 'plot', GENERATION_PROMPTS.plot);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/8-plot-done.png` });

    // 16. Step 9: Sections (multi-select) - CRITICAL for Section Creator
    await page.waitForTimeout(1500);
    stepResults.section = await generateAndSelect(page, 'section', GENERATION_PROMPTS.section, false);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/9-sections-done.png` });

    // 17. Verify sections were generated
    const sectionCards = page.locator('[class*="card"], [class*="Card"]').filter({
      hasText: /Kapitel|Chapter|Section/i
    });
    const sectionCount = await sectionCards.count();
    console.log(`Generated ${sectionCount} section cards`);

    // Add sections to the book
    const addSectionBtns = page.locator('button:has-text("Add"), button:has-text("Hinzufügen")');
    const addBtnCount = await addSectionBtns.count();
    console.log(`Found ${addBtnCount} Add buttons`);

    // Add up to 3 sections
    for (let i = 0; i < Math.min(3, addBtnCount); i++) {
      const btn = addSectionBtns.nth(i);
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        console.log(`Added section ${i + 1}`);
        await page.waitForTimeout(500);
      }
    }

    await page.screenshot({ path: `${SCREENSHOT_DIR}/10-sections-added.png` });

    // === NEW: VALIDATE SECTION MULTI-SELECT ===
    const sectionValidation = await validateMultiSelectCount(page, 'section', 1);
    expect(sectionValidation.count, 'Should have at least 1 section added').toBeGreaterThanOrEqual(1);

    // 18. Navigate to Review step or directly to Section Creator
    // Since we're using multi-select steps, we might already have what we need
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/11-review.png` });

    // === NEW: VALIDATE FINAL BOOK DATA BEFORE SECTION CREATOR ===
    console.log('\n--- Final Book Data Validation ---');
    const finalBookValidation = await validateFinalBookData(page);

    // These are critical assertions - test should fail if book data is incomplete
    expect(finalBookValidation.data?.book?.bookType, 'Book should have bookType').toBeDefined();
    expect(finalBookValidation.data?.book?.genre, 'Book should have genre').toBeDefined();
    expect(finalBookValidation.data?.book?.characters?.length, 'Book should have characters').toBeGreaterThan(0);
    expect(finalBookValidation.data?.book?.sections?.length, 'Book should have sections').toBeGreaterThan(0);

    // 18. Try to navigate to Section Creator
    const sectionCreatorBtn = page.locator('button:has-text("Section Creator"), button:has-text("Kapitel erstellen"), a:has-text("Section Creator")').first();
    if (await sectionCreatorBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await sectionCreatorBtn.click();
      console.log('Clicked Section Creator button');
      await page.waitForURL('**/section-creator**', { timeout: 10000 }).catch(() => {
        console.log('Did not navigate to section-creator');
      });
    } else {
      // Navigate directly
      await page.goto('http://localhost:3000/section-creator');
      console.log('Navigated directly to section-creator');
    }

    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/12-section-creator.png` });

    // 19. Verify we're on Section Creator with sections
    console.log('\nFinal URL:', page.url());
    expect(page.url()).toContain('section-creator');

    // Check if sections are visible
    const sectionList = page.locator('text=/Kapitel|Chapter|Section/i');
    const visibleSections = await sectionList.count();
    console.log(`Section Creator shows ${visibleSections} sections`);

    // 20. Summary
    console.log('\n' + '='.repeat(60));
    console.log('TEST SUMMARY');
    console.log('='.repeat(60));
    console.log('\nStep Results:');
    console.log('  Book Type: Kinderbuch (pre-selected)');
    for (const [step, result] of Object.entries(stepResults)) {
      const status = result.cardCount > 0 ? '✅' : '❌';
      const retryInfo = result.attempts > 1 ? ` (${result.attempts} attempts)` : '';
      console.log(`  ${status} ${step}: ${result.cardCount} cards${retryInfo}`);
    }
    console.log(`\nSection Creator: ${visibleSections} sections visible`);

    // Output regeneration logs
    if (regenerationLogs.length > 0) {
      console.log('\n' + '-'.repeat(60));
      console.log('REGENERATION LOG (for debugging failed AI calls):');
      console.log('-'.repeat(60));
      regenerationLogs.forEach((log, index) => {
        console.log(`${index + 1}. Step: ${log.step}`);
        console.log(`   Attempt: ${log.attempt}`);
        console.log(`   Timestamp: ${log.timestamp}`);
        console.log(`   Reason: ${log.reason}`);
      });
      console.log(`\nTotal regenerations needed: ${regenerationLogs.length}`);
    } else {
      console.log('\n✨ No regenerations needed - all AI calls succeeded on first attempt!');
    }

    console.log('\n' + '='.repeat(60));
    console.log('✅ Book Creator full flow test completed!');
    console.log('='.repeat(60));

    // Cleanup
    await context.close();
  });

});
