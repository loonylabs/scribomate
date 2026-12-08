# E2E Testing Guide

End-to-End Tests for Scribomate Next.js Frontend using Playwright.

> **See also:** [TESTING.md](./TESTING.md) for Unit Tests (Vitest) and API Tests

## Architecture Note (2025-12-18)

The app uses a **server-first architecture**:

| Data | Storage | E2E Test Impact |
|------|---------|-----------------|
| Book Data | Server + React State | Tests need authenticated user, data from server |
| Whiteboard Session | In-Memory Context | **No page refresh during flow** - data lost on reload |
| User Preferences | localStorage | Can be set via `page.evaluate()` |

**Important for Whiteboard Tests**: The whiteboard flow uses `WhiteboardSessionContext` which is in-memory only. Tests must complete the entire flow without page refresh, or mock data will be auto-generated.

## Prerequisites

1. **Next.js App running**: `npm run dev` (Port 3000) - includes both frontend and API routes
2. **Stripe CLI** (for payment tests):
   ```bash
   stripe listen --forward-to localhost:3000/api/stripe/webhook
   ```

## Quick Start

```bash
# Run all tests (headless)
npx playwright test

# Run specific test file
npx playwright test credit-purchase-flow.spec.ts

# Run with visible browser (headed)
npx playwright test --headed

# Run single browser only
npx playwright test --project=chromium

# Debug mode (step through)
npx playwright test --debug
```

## Test Structure

```
tests/
├── e2e/
│   ├── fixtures/
│   │   └── auth.fixture.ts              # Authenticated test setup
│   ├── helpers/
│   │   └── log-validator.ts             # Backend log validation
│   │
│   ├── # ⭐ Primary E2E Tests (AI Generation)
│   ├── credit-purchase-flow.spec.ts     # Stripe payment flow
│   ├── whiteboard-simple.spec.ts        # Quick whiteboard test
│   ├── whiteboard-full-flow.spec.ts     # Complete whiteboard → BookCreator
│   ├── book-creator-full-flow.spec.ts   # Complete BookCreator wizard
│   ├── section-creator-flow.spec.ts     # Complete SectionCreator wizard
│   ├── book-delete.spec.ts              # 🧹 Cleanup utility
│   │
│   ├── # Backend Log Validation Tests
│   ├── whiteboard-flow.spec.ts          # Whiteboard with log validation
│   ├── book-creator-flow.spec.ts        # BookCreator with log validation
│   │
│   ├── # UI/Navigation Tests (No AI)
│   ├── smoke.spec.ts                    # Basic page load tests
│   ├── auth.spec.ts                     # Authentication UI flows
│   ├── settings.spec.ts                 # Settings pages navigation
│   ├── pricing.spec.ts                  # Pricing/credit pages
│   ├── whiteboard.spec.ts               # Whiteboard navigation flows
│   ├── book-creator.spec.ts             # BookCreator UI structure
│   │
│   ├── # Compliance & Persistence Tests
│   ├── gdpr-compliance.spec.ts          # GDPR/Legal compliance
│   ├── data-persistence.spec.ts         # User preferences persistence (theme, lang, consent)
│   │
│   ├── # Debug/Development Helpers
│   ├── basic-auth-test.spec.ts          # Auth verification helper
│   ├── debug-storage.spec.ts            # Storage inspection
│   ├── debug-initscript.spec.ts         # InitScript auth approach
│   └── debug-cookies.spec.ts            # Cookie auth approach
│
└── check-credits.js                     # Utility: Check user credits
```

---

## ⭐ Primary E2E Tests (AI Generation)

These tests make actual AI calls and require credits.

### 1. Credit Purchase Flow (`credit-purchase-flow.spec.ts`)

**Purpose**: Tests complete Stripe payment flow with legal compliance.

**What it tests**:
- Navigate to `/credit-packages` page
- Select Starter package
- Accept withdrawal consent checkbox (§356 BGB)
- Complete Stripe Checkout (test card: 4242 4242 4242 4242)
- Fill shipping address (German address)
- Verify redirect to success page

**Requirements**: Stripe CLI running for webhook

```bash
npx playwright test credit-purchase-flow.spec.ts --project=chromium --headed --timeout=180000
```

---

### 2. Whiteboard Simple (`whiteboard-simple.spec.ts`) ⭐ Recommended

**Purpose**: Quick single-message whiteboard test for rapid validation.

**What it tests**:
- Creates new book via mode-type-selection (Kinderbuch)
- Navigates through strategy-selection → dialog → conversation
- Handles "Start Over?" modal if present
- Opens model selector and selects budget model (gemini-2.5-flash-lite)
- Sends single message: "Fantasy-Geschichte über einen Drachen"
- Waits for AI response (spinner disappears)
- Verifies readiness score changed

**Assertions (Updated Dec 2025)**:
- **AI Response Validation**:
  - `expect(hasContent).toBe(true)` - Response not empty
  - `expect(responseLength).toBeGreaterThan(50)` - Substantial content (>50 chars)
  - `expect(hasErrorText).toBe(false)` - No error indicators
- **Readiness Score Validation**:
  - `expect(score).toBeGreaterThanOrEqual(0)` - Valid score
- **Conversation Persistence Validation**:
  - `expect(messageCount).toBeGreaterThan(0)` - Messages stored
  - `expect(hasUserMessage).toBe(true)` - Has user message
  - `expect(hasAssistantMessage).toBe(true)` - Has AI response

**Key Implementation Details**:
- **localStorage Key**: `scribomate_book_data` (WITHOUT @ prefix!)
- **Data Path**: `whiteboard.conversationHistory[]` for messages
- **Readiness Path**: `whiteboard.readinessScore`
- **Model Selection**: Uses robust `selectBudgetModel()` helper with retry logic

**Helper Functions Added:**
- `validateAIResponse()` - Validates AI response content and error absence
- `validateReadinessScore()` - Validates readiness score in localStorage
- `validateConversationPersistence()` - Validates conversation history persistence
- `selectBudgetModel()` - Robust model selection with retry logic
- `isModelSelectorOpen()` / `closeModelSelector()` - Modal handling helpers

**Requirements**: User needs credits

```bash
npx playwright test whiteboard-simple.spec.ts --project=chromium --headed --timeout=180000
```

---

### 3. Whiteboard Full Flow (`whiteboard-full-flow.spec.ts`) ⭐ Complete Flow

**Purpose**: Complete whiteboard → extraction → BookCreator integration test.

**What it tests**:
- Creates new Kinderbuch via mode-type-selection
- Navigates through strategy-selection → dialog → conversation
- Sends 5 messages building story context:
  1. "Fantasy-Geschichte über einen jungen Drachen der fliegen lernen will"
  2. "Der Drache heißt Flammir, 50 Jahre alt, lebt in den Nebelbergen"
  3. "Beste Freundin ist Elfe Luna, die ihm beim Fliegen helfen will"
  4. "Flammir hat Höhenangst - peinlich für einen Drachen"
  5. "Am Ende überwindet Flammir seine Angst mit Luna"
- Tracks readiness score after each message
- When readiness >= 20%: clicks "Ideen extrahieren"
- On extraction page: selects budget model, clicks "Extraktion starten"
- Waits for extraction to complete
- Clicks "BookCreator starten" to navigate to BookCreator

**Assertions (Updated Dec 2025)**:
- **Conversation Validation** (after 5 messages):
  - `expect(messageCount).toBeGreaterThanOrEqual(8)` - 5 user + 3+ AI messages
  - `expect(userMessageCount).toBeGreaterThan(0)` - Has user messages
  - `expect(assistantMessageCount).toBeGreaterThan(0)` - Has AI responses
  - `expect(averageResponseLength).toBeGreaterThan(100)` - Substantial responses (>100 chars avg)
  - `expect(hasErrorsInResponses).toBe(false)` - No error text in AI responses
- **Readiness Score Validation**:
  - `expect(currentScore).toBeGreaterThanOrEqual(0)` - Valid score
  - `expect(currentScore).toBeLessThanOrEqual(100)` - Not over 100%
- **Final Whiteboard State**:
  - `expect(sessionId).not.toBeNull()` - Has session ID
  - `expect(messageCount).toBeGreaterThan(0)` - Messages persisted
- **Extraction Prompts Validation** (if readiness >= 20%):
  - `expect(promptCount).toBeGreaterThanOrEqual(2)` - Has extracted prompts
  - `expect(hasGenrePrompt || hasSettingPrompt).toBe(true)` - Key prompts exist
- **BookCreator Handoff** (if navigated):
  - `expect(hasWhiteboardData).toBe(true)` - Whiteboard data persists
  - `expect(hasExtractedPrompts || hasContext).toBe(true)` - Data available for BC

**Key Implementation Details**:
- **localStorage Key**: `scribomate_book_data` (WITHOUT @ prefix!)
- **Data Paths**:
  - Conversation: `whiteboard.conversationHistory[]`
  - Readiness: `whiteboard.readinessScore`
  - Extraction: `whiteboard.extractedPrompts.{genrePrompt, settingPrompt, ...}`
  - Context: `whiteboard.context` or `whiteboard.brainstormData`
- **Model Selection**: Uses robust `selectBudgetModel()` helper with retry logic

**Helper Functions Added:**
- `validateConversation()` - Multi-message conversation validation
- `validateReadinessProgression()` - Readiness threshold validation
- `validateExtractedPrompts()` - Extraction prompts validation
- `validateWhiteboardContext()` - Context/brainstorm data validation
- `validateBookCreatorHandoff()` - Whiteboard→BookCreator data transfer
- `validateFinalWhiteboardState()` - Final session state validation

**Requirements**: User needs credits (~2-3 minutes runtime)

```bash
npx playwright test whiteboard-full-flow.spec.ts --project=chromium --headed --timeout=300000
```

---

### 4. Book Creator Full Flow (`book-creator-full-flow.spec.ts`) ⭐ Complete Wizard

**Purpose**: Complete BookCreator wizard with all entity generations.

**What it tests**:
- Creates new Kinderbuch via mode-type-selection
- Navigates through all wizard steps:
  1. Book Type → Kinderbuch
  2. Genre → Generate with "magisches Abenteuer im Wald"
  3. Setting → Generate with "verzauberter Wald mit Baumhaus"
  4. Audience → Generate with "Kinder 6-10 Jahre"
  5. Plot → Generate with "Eichhörnchen rettet den Wald"
  6. Narrative → Generate with "spannend und humorvoll"
  7. Characters → Generate, Add via `+ Add` button, navigate via ArrowRight button
  8. Sections → Generate and add for Section Creator
- Uses budget model (gemini-2.5-flash-lite) to minimize costs
- Handles regeneration when AI returns invalid results
- Tracks regeneration attempts with timestamps for debugging
- Navigates to Section Creator at the end

**Assertions (Updated Dec 2025)**:
- **Entity Generation Validation**: Each step validates:
  - Cards were generated (`cardCount > 0`)
  - Cards have title (`h4` or `h3` visible)
  - Cards have description (`p` tag visible)
  - Content is not empty/error (>20 chars, no "undefined"/"Error")
- **Multi-Select Validation**: Character and Section steps verify:
  - At least 1 item added to collection
  - Sidebar count indicator shows correct number
- **Final Book Data Validation**: Before Section Creator navigation:
  - `bookType` is defined
  - `genre` is defined
  - `characters` array has at least 1 item
  - `sections` array has at least 1 item

**Key Implementation Details**:
- **Model Selection**: Robust `selectBudgetModel()` helper with retry logic and verification
- **Modal Handling**: `isModelSelectorOpen()`, `closeModelSelector()` helpers with multiple fallback strategies (click outside, Escape key)
- **Tab Verification**: Verifies Budget tab is actually active before selecting model
- **Character Navigation**: Uses `button.bg-purple-600.rounded-full` selector for ArrowRight button on EntityCards (the button has no `title` attribute)
- **Single-select steps** (Genre, Setting, etc.): Click card to select, ArrowRight navigates to next step
- **Multi-select steps** (Character, Section): Click `+ Add` to add to collection, then ArrowRight to continue

**Requirements**: User needs credits (~2-3 minutes runtime)

```bash
npx playwright test book-creator-full-flow.spec.ts --project=chromium --headed --timeout=600000
```

---

### 5. Section Creator Flow (`section-creator-flow.spec.ts`) ⭐ Complete Wizard

**Purpose**: Complete Section Creator wizard from BookCreator through beats, draft, and summary.

**What it tests**:

**Phase 1 - BookCreator Setup**:
- Creates new Kinderbuch via mode-type-selection
- Selects Book Type (Kinderbuch)
- Generates Genre with budget model
- Navigates to Sections step
- Generates and adds 3 sections

**Phase 2 - Section Creator**:
- Navigates to Section Creator page
- First section auto-selects

**Phase 3 - Beats Step**:
- Selects budget model (gemini-2.5-flash-lite)
- Generates beats with prompt
- Selects first beat and continues to drafts

**Phase 4 - Drafts Step**:
- Generates draft (button-based, no prompt)
- Selects draft

**Phase 5-6 - Summary Step**:
- Jumps to Summary step
- Generates summary
- Validates "Section Complete" message

**Assertions (Updated Dec 2025)**:
- **Beat Validation**: Each beat step validates:
  - At least 2 beats generated (`beatCount >= 2`, UseCase requests 2)
  - Cards have title (`h4` or `h3` visible)
  - Cards have description (`p` tag visible)
  - Checks for narrative elements (Goal/Conflict/Turn)
- **Draft Validation**: Draft step validates:
  - At least 1 draft generated
  - Content length > 100 characters (substantial text)
  - No error indicators ("Error", "Fehler", "undefined")
- **Summary Validation**: Summary step validates:
  - Summary step indicator visible
  - At least 2 summary categories visible (Characters, Locations, Mood, etc.)
- **Final Data Validation**: Before test completion:
  - `beats` array in localStorage has entries
  - `drafts` array in localStorage has entries
  - Soft check for `summaries` persistence

**Key Implementation Details**:
- **Model Selection**: Robust `selectBudgetModel()` helper with retry logic and verification (copied from book-creator-full-flow.spec.ts)
- **Modal Handling**: `isModelSelectorOpen()`, `closeModelSelector()` helpers with multiple fallback strategies
- Uses `triggerGenerationButton()` for steps without prompt input (drafts, summary)
- Handles wizard step navigation via sidebar buttons
- Includes retry logic with regeneration logging
- Screenshots at each major step for debugging
- **localStorage Key**: `scribomate_book_data` (WITHOUT @ prefix!)
- **Data Paths** (different locations!):
  - Beats: `data.ui.sectionCreator.suggestions.beats[]`
  - Drafts: `data.ui.sectionCreator.suggestions.drafts[]`
  - Summary: `data.book.sectionSummary` (single object, NOT in suggestions!)

**Helper Functions Added:**
- `validateBeatGeneration()` - Validates beat card structure and narrative elements
- `validateDraftContent()` - Validates draft content length and error absence
- `validateSummaryStructure()` - Validates summary categories visibility
- `validateFinalSectionData()` - Validates localStorage section data

**Requirements**: User needs credits (~3-5 minutes runtime)

```bash
npx playwright test section-creator-flow.spec.ts --project=chromium --headed --timeout=900000
```

---

### 6. Book Deletion (`book-delete.spec.ts`) 🧹 Cleanup

**Purpose**: Deletes test books created by other tests.

**What it tests**:
- Dashboard → RecentBooks section
- Clicks "Alle anzeigen" / "View all" to open BookManagementDialog
- Finds delete buttons (red background: `button[class*="bg-red"]`)
- Deletes books and confirms each deletion via confirmation dialog

**Two modes available**:

| Mode | Behavior | Command |
|------|----------|---------|
| Normal | Delete up to 3 books, keep at least 1 | `npx playwright test book-delete.spec.ts --project=chromium --headed` |
| `@all` | Delete ALL books until list is empty | `npx playwright test book-delete.spec.ts --project=chromium --headed --grep="@all"` |

**Tip**: Run after other tests to clean up test data. Use `--grep="@all"` for complete cleanup.

```bash
# Normal: Delete up to 3 books (keeps at least 1)
npx playwright test book-delete.spec.ts --project=chromium --headed

# Delete ALL books until list is empty
npx playwright test book-delete.spec.ts --project=chromium --headed --grep="@all"
```

---

## Backend Log Validation Tests

These tests validate backend behavior by reading log files.

### 6. Whiteboard Flow (`whiteboard-flow.spec.ts`)

**Purpose**: Validates whiteboard AI calls with backend log inspection.

**What it tests**:
- Dialog strategy with "bei_null" user type
- System message contains "IDEENGEBER" persona
- Response has required fields: `assistantMessage`, `smartOptions`, `readinessScore`, `tags`
- Smart options are exactly 3 items
- Readiness score between 0 and 1
- Conversation context builds correctly over multiple messages

**Requirements**: User needs credits, backend logs enabled

```bash
npx playwright test whiteboard-flow.spec.ts --project=chromium --headed --timeout=120000
```

---

### 7. Book Creator Flow (`book-creator-flow.spec.ts`)

**Purpose**: Validates BookCreator AI calls with backend log inspection.

**What it tests**:
- Genre generation includes BookType context (Kinderbuch → "6-12 Jahre", "kindgerecht")
- Setting generation uses selected genre context
- Character generation includes all previous context
- Response contains expected JSON structure (Genre_Name, Genre_Beschreibung, etc.)
- Model used is correct (gemini/claude/gpt)

**Requirements**: User needs credits, backend logs enabled

```bash
npx playwright test book-creator-flow.spec.ts --project=chromium --headed --timeout=120000
```

---

## UI/Navigation Tests (No AI Calls)

These tests verify UI structure and navigation without making AI calls.

### 8. Smoke Tests (`smoke.spec.ts`)

**Purpose**: Basic sanity checks that pages load correctly.

**What it tests**:
- Homepage loads with title containing "Scribomate"
- Mode selection page loads
- Settings page loads
- Pricing redirects unauthenticated users to `/credit-promo`
- Legal pages load (Impressum, Datenschutz, AGB)
- Navigation from home to mode selection works
- Footer links work
- Dark mode toggle changes theme

```bash
npx playwright test smoke.spec.ts
```

---

### 9. Auth Tests (`auth.spec.ts`)

**Purpose**: Tests authentication UI flows.

**What it tests**:
- Account settings shows login prompt when not authenticated
- Login form has email and password fields
- Can enter credentials
- Signup link is available
- Protected routes are accessible (may show login prompt)
- Account deletion option exists (GDPR Art. 17)
- Deletion requires confirmation with legal notices

```bash
npx playwright test auth.spec.ts
```

---

### 10. Settings Tests (`settings.spec.ts`)

**Purpose**: Tests settings hub navigation and preferences.

**What it tests**:
- Settings hub loads with all sections
- Can navigate to Account, Billing, Preferences, Usage, Legal settings
- Theme toggle works and persists across navigation
- Language selector is present

```bash
npx playwright test settings.spec.ts
```

---

### 11. Pricing Tests (`pricing.spec.ts`)

**Purpose**: Tests pricing and credit package pages.

**What it tests**:
- Pricing router redirects unauthenticated users to promo
- Credit promo page shows packages without prices
- Credit packages page shows prices in USD
- Has coupon code input
- Buy button opens confirmation modal
- Confirmation modal has withdrawal checkbox (§356 BGB)
- Payment success page shows credits and navigation buttons

```bash
npx playwright test pricing.spec.ts
```

---

### 12. Whiteboard UI Tests (`whiteboard.spec.ts`)

**Purpose**: Tests whiteboard page navigation and structure.

**What it tests**:
- Strategy selection page shows 3 options (Dialog, Decomposition, Wild Ideas)
- Can select each strategy and navigate to corresponding page
- Dialog entry shows user type selection
- Decomposition entry has title input for DNA extraction
- Wild Ideas entry has constraint input
- Conversation page loads
- Can send a message (UI only, no AI response validation)
- Extraction, Prompts, and Naming pages load

```bash
npx playwright test whiteboard.spec.ts
```

---

### 13. Book Creator UI Tests (`book-creator.spec.ts`)

**Purpose**: Tests BookCreator and Section Creator UI structure.

**What it tests**:
- Books page loads
- Book creator page loads with wizard step indicators
- Can navigate through wizard steps
- Section creator page loads with wizard steps (Beat, Draft, Critique, Rewrite, Summary)
- Has section/chapter list
- Can select a section
- Generate button is present and enabled

```bash
npx playwright test book-creator.spec.ts
```

---

## Compliance & Persistence Tests

### 14. GDPR Compliance (`gdpr-compliance.spec.ts`)

**Purpose**: Validates legal compliance requirements.

**What it tests**:
- ToS checkbox required before Google sign-in (§305 BGB)
- Shows error when ToS not accepted
- Data retention info visible on account page
- Account deletion available (GDPR Art. 17)
- Deletion confirmation has warning text
- Data cleanup API endpoint responds correctly
- Data cleanup POST requires authorization
- Privacy page contains required GDPR sections
- Terms page is accessible
- Imprint has required German legal info (DDG)
- Credit packages have withdrawal consent (§356 BGB)

```bash
npx playwright test gdpr-compliance.spec.ts
```

---

### 15. Data Persistence (`data-persistence.spec.ts`)

**Purpose**: Tests localStorage data persistence across page reloads.

**What it tests**:
- Dark/light mode persists after reload
- Language setting persists (i18nextLng)
- Book type selection persists
- Whiteboard phase persists
- Whiteboard strategy persists
- AI model selection persists
- Cookie consent persists
- Can clear all localStorage

```bash
npx playwright test data-persistence.spec.ts
```

---

## Debug/Development Helpers

These tests help debug authentication and storage issues.

### 16. Basic Auth Test (`basic-auth-test.spec.ts`)

**Purpose**: Verify auth setup and book creation works.

**What it tests**:
- Gets session via Supabase API
- Sets up browser with auth cookie
- Verifies user is logged in (no Login button, has Avatar)
- Navigates to mode-type-selection
- Clicks Kinderbuch → Book Wizard
- Checks localStorage for book data
- Verifies books in database

```bash
npx playwright test basic-auth-test.spec.ts --headed
```

---

### 18. Debug Storage (`debug-storage.spec.ts`)

**Purpose**: Test localStorage-based auth approach.

**What it tests**:
- Gets session from API
- Sets session in localStorage directly
- Reloads page and checks auth state

```bash
npx playwright test debug-storage.spec.ts --headed
```

---

### 19. Debug InitScript (`debug-initscript.spec.ts`)

**Purpose**: Test addInitScript auth approach.

**What it tests**:
- Uses `context.addInitScript()` to set localStorage BEFORE page loads
- Verifies if this approach works for auth

```bash
npx playwright test debug-initscript.spec.ts --headed
```

---

### 20. Debug Cookies (`debug-cookies.spec.ts`)

**Purpose**: Test cookie-based auth (how @supabase/ssr actually works).

**What it tests**:
- Sets auth cookie with `base64-` prefix
- Verifies auth state with cookie-based session
- This is the approach that actually works!

```bash
npx playwright test debug-cookies.spec.ts --headed
```

---

## Authentication

Tests use cookie-based Supabase auth (`@supabase/ssr`):

```typescript
// Cookie format
const cookieName = `sb-${PROJECT_REF}-auth-token`;
const cookieValue = 'base64-' + base64url(JSON.stringify(session));
```

### Using Auth Fixture

```typescript
import { test, expect } from '../fixtures/auth.fixture';

test('authenticated test', async ({ authenticatedPage }) => {
  await authenticatedPage.goto('/whiteboard');
  // User is already logged in
});
```

### Manual Cookie Setup

```typescript
const context = await browser.newContext();
await context.addCookies([{
  name: `sb-${PROJECT_REF}-auth-token`,
  value: 'base64-' + stringToBase64URL(JSON.stringify(sessionObj)),
  domain: 'localhost',
  path: '/',
  httpOnly: false,
  secure: false,
  sameSite: 'Lax'
}]);
```

---

## Utility Scripts

### Check User Credits

```bash
node tests/check-credits.js
```

Shows:
- Credit ledger entries (last 5)
- Purchase history (last 5)
- Current balance via RPC
- user_credit_balances table

---

## Configuration

### `playwright.config.ts`

| Setting | Value |
|---------|-------|
| Base URL | `http://localhost:3000` |
| Test Dir | `./tests/e2e` |
| Parallel | Yes |
| Screenshot | On failure |
| Video | On retry |

### Browsers

- `chromium` - Chrome
- `firefox` - Firefox
- `webkit` - Safari
- `mobile-chrome` - Pixel 5
- `mobile-safari` - iPhone 13
- `tablet` - iPad Pro

---

## Common Commands

```bash
# All tests, all browsers
npx playwright test

# Single browser, headed
npx playwright test --project=chromium --headed

# Specific test, with timeout
npx playwright test credit-purchase-flow --timeout=180000

# Generate HTML report
npx playwright show-report

# Update snapshots
npx playwright test --update-snapshots

# List all tests
npx playwright test --list

# Run tests matching pattern
npx playwright test -g "whiteboard"

# Run in debug mode
npx playwright test --debug
```

---

## Troubleshooting

### Auth not working
- Check cookie format: must use `base64-` prefix
- Verify session is valid (not expired)
- Cookie domain must be `localhost`

### Stripe webhook 404
- Check path: `/api/stripe/webhook` (not `/webhook/stripe`)
- Verify Next.js app is running on port 3000

### Credits not added
- Stripe CLI must be running
- Check webhook secret matches `.env`
- Run `node tests/check-credits.js` to verify

### Test timeout
- Add `--timeout=180000` for long tests (Stripe, AI generation)
- Use `--headed` to see what's happening

### "No active book" error in whiteboard
- Fixed in commit: Context now persists `activeBookId` to localStorage
- The `ScribomateBookStorageContext` loads active book ID on mount
- Both `BookSyncService` and Context use same storage key `@active_book_id`

### Selector matches multiple elements
- Use `.first()` or `.last()` to narrow down
- Example: `.animate-spin` may match multiple spinners

### Modal interrupts test flow
- Check for "Start Over?" modal after navigation
- Use helper function to dismiss modals

### EntityCard ArrowRight button not found
- The ArrowRight button on EntityCards has **no `title` attribute**
- Do NOT use `button[title="..."]` selector
- Use: `button.bg-purple-600.rounded-full` for the purple continue button
- Fallbacks: `button[class*="purple-600"][class*="rounded"]` or `svg.lucide-arrow-right`

### Model selector modal blocks clicks
- Modal overlay (`div.fixed.inset-0.z-50`) intercepts pointer events
- **Solution**: Use the robust helper functions in `book-creator-full-flow.spec.ts`:
  - `isModelSelectorOpen(page)` - Checks if modal is visible
  - `closeModelSelector(page, maxAttempts)` - Tries click outside + Escape with retries
  - `selectBudgetModel(page, maxRetries)` - Full selection flow with verification
- These helpers use `{ force: true }` clicks and verify tab activation before model selection

---

## CI/CD Notes

For CI environments:
- Set `CI=true` environment variable
- Tests run sequentially (workers: 1)
- Retries enabled (2x)
- Payment webhooks need a tunnel — full procedure in
  [LOCAL-DEVELOPMENT.md](LOCAL-DEVELOPMENT.md) § "Testing purchases locally (Lemon Squeezy)".
  (Said "Stripe" until 2026-08-01; payments moved to Lemon Squeezy long before.)

---

## Test Categories Summary

| Category | Tests | AI Calls | Credits Needed |
|----------|-------|----------|----------------|
| Primary E2E | 6 | Yes | Yes |
| Log Validation | 2 | Yes | Yes |
| UI/Navigation | 6 | No | No |
| Compliance | 2 | No | No |
| Debug | 5 | Varies | No |
| **Total** | **21** | | |
