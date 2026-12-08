# Integration Tests Live Mode - Analysis & Solutions

## Problem Summary

The integration tests for UseCases cannot run in **Live Mode** (with actual LLM calls) because of a module resolution mismatch between **Vitest's ESM resolver** and **Node.js CommonJS require()**.

### Current State
- **Dry Mode** (default): ✅ Works - Tests prompt generation without LLM calls
- **Live Mode** (`INTEGRATION_TEST_LLM=true`): ❌ Fails - Module resolution error

### Root Cause

The UseCases use **dynamic `require('@/...')`** statements which fail at runtime:

```typescript
// This pattern fails with Vitest:
const { BookContextRequestParser } = require('@/shared/utils/request-parser/BookContextRequestParser');
// Error: Cannot find module '@/shared/utils/request-parser/BookContextRequestParser'
```

**Why it fails:**
1. Vitest uses **Vite's ESM bundler** which correctly resolves `@/` aliases via `resolve.alias` config
2. Dynamic `require()` bypasses Vitest and uses **Node.js CJS loader** directly
3. Node.js doesn't know about the `@/` alias - it only works at compile-time

**Proof of concept test showed:**
- `await import('@/...')` ✅ Works (Vitest resolves the alias)
- `require('@/...')` ❌ Fails (Node.js doesn't know the alias)

---

## Affected Files (6 locations)

| File | Line | Pattern |
|------|------|---------|
| `scribomate-base-ai.usecase.ts` | 191 | `require('@/shared/utils/request-parser/BookContextRequestParser')` |
| `create-section-beats.usecase.ts` | 59 | Same |
| `create-section-critique.usecase.ts` | 67 | Same |
| `create-section-drafts.usecase.ts` | 61 | Same |
| `create-section-rewrite.usecase.ts` | 67 | Same |
| `create-section-summary.usecase.ts` | 86 | Same |

### Why Dynamic Require Was Used (Historical)

The comment in the code says:
```typescript
// Dynamically import to avoid circular dependencies
const { BookContextRequestParser } = require('@/shared/utils/request-parser/BookContextRequestParser');
```

**However: Analysis shows NO circular dependencies exist!**

The import chain is clean:
```
BookContextRequestParser.ts
  ↓ imports
  ├── data-extractor.ts → @/shared/types/wizard.types, @/lib/logging
  └── prompt-formatter.ts → @/shared/types/wizard.types, @/lib/logging

UseCases (ScribomateBaseAIUseCase etc.)
  ↓ would import
  BookContextRequestParser.ts
```

**Conclusion:** The dynamic `require()` was likely:
- Added preemptively (fear of circular deps that don't exist)
- Copied from another project
- Or was needed historically but is no longer necessary

This means **Option 1 (Static Imports) is simpler than expected!**

---

## Solution Options

### Option 1: Static Imports (Recommended) ⭐

**Effort:** Low (30-60 min)
**Risk:** Very Low
**Maintainability:** Best

Simply convert dynamic `require()` to static `import`. No refactoring needed since there are no circular dependencies!

```typescript
// Before (problematic):
protected formatUserMessage(prompt: any): string {
  const { BookContextRequestParser } = require('@/shared/utils/request-parser/BookContextRequestParser');
  return BookContextRequestParser.parseRequest(prompt);
}

// After (solution):
import { BookContextRequestParser } from '@/shared/utils/request-parser/BookContextRequestParser';

protected formatUserMessage(prompt: any): string {
  return BookContextRequestParser.parseRequest(prompt);
}
```

**Implementation Steps:**
1. Add static import to each affected file
2. Remove the dynamic `require()` call
3. Run tests in both dry and live mode
4. Verify API routes still work

---

### Option 2: Use Relative Paths in require()

**Effort:** Low (30 min)
**Risk:** Medium (path changes break it)
**Maintainability:** Poor

Replace alias paths with relative paths:

```typescript
// Before:
const { BookContextRequestParser } = require('@/shared/utils/request-parser/BookContextRequestParser');

// After:
const { BookContextRequestParser } = require('../../../shared/utils/request-parser/BookContextRequestParser');
```

**Pros:** Quick fix
**Cons:**
- Fragile to file moves
- Inconsistent with rest of codebase
- Doesn't solve underlying architectural issue

---

### Option 3: Test via API Routes Instead of UseCases

**Effort:** Medium (2-3 hours)
**Risk:** Low
**Maintainability:** Good

Instead of testing UseCases directly, test the API routes that use them:

```typescript
// Instead of:
const result = await createSectionBeatsUseCase.execute(request);

// Test via API:
const response = await fetch('/api/ai/section/beats', {
  method: 'POST',
  body: JSON.stringify(request),
});
const result = await response.json();
```

**Implementation:**
1. Create test helper for API route testing
2. Use `next/test-utils` or `supertest` equivalent
3. Rewrite live tests to call API endpoints

**Pros:**
- Tests the full stack (more realistic)
- No import issues (API routes run in Next.js context)
- Catches integration bugs at route level

**Cons:**
- Requires running Next.js server during tests
- Slightly slower than direct UseCase calls
- More setup required

---

### Option 4: Vitest Module Alias Registration for CJS

**Effort:** Low (30 min)
**Risk:** Medium
**Maintainability:** Medium

Register the `@/` alias for Node.js CJS loader in Vitest setup:

```typescript
// tests/setup.ts
import { Module } from 'module';
import path from 'path';

const originalResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith('@/')) {
    request = path.resolve(__dirname, '../src', request.slice(2));
  }
  return originalResolveFilename.call(this, request, parent, isMain, options);
};
```

**Pros:** Minimal code changes
**Cons:**
- Hacky/non-standard
- May conflict with future Node.js/Vitest versions
- Doesn't fix the underlying architectural issue

---

### Option 5: Async Dynamic Import Instead of require()

**Effort:** Medium (1-2 hours)
**Risk:** Low
**Maintainability:** Good

Replace `require()` with `await import()` which Vitest resolves correctly:

```typescript
// Before:
protected formatUserMessage(prompt: any): string {
  const { BookContextRequestParser } = require('@/shared/utils/request-parser/BookContextRequestParser');
  return BookContextRequestParser.parseRequest(prompt);
}

// After:
protected async formatUserMessage(prompt: any): Promise<string> {
  const { BookContextRequestParser } = await import('@/shared/utils/request-parser/BookContextRequestParser');
  return BookContextRequestParser.parseRequest(prompt);
}
```

**Challenge:** The base class `formatUserMessage` is synchronous. Making it async requires:
1. Changing the method signature in `@loonylabs/llm-middleware` base class, OR
2. Using a different hook point that already supports async

---

## Recommended Approach

**Primary: Option 1 (Static Imports)**

This is the cleanest solution that:
- Fixes the root cause
- Improves code quality
- Works reliably with all test runners
- Follows TypeScript/ESM best practices

**Fallback: Option 3 (API Route Tests)**

If circular dependencies prove too complex to untangle, testing via API routes:
- Still achieves the goal of live LLM testing
- More realistic end-to-end coverage
- Acceptable trade-off in complexity

---

## Impact Assessment

### Files to Modify for Option 1

| File | Changes Required |
|------|------------------|
| `scribomate-base-ai.usecase.ts` | Add static import, remove require |
| `create-section-beats.usecase.ts` | Add static import, remove require |
| `create-section-critique.usecase.ts` | Add static import, remove require |
| `create-section-drafts.usecase.ts` | Add static import, remove require |
| `create-section-rewrite.usecase.ts` | Add static import, remove require |
| `create-section-summary.usecase.ts` | Add static import, remove require |

**No new files needed!** The analysis confirmed no circular dependencies exist.

### Testing After Fix

1. Run dry mode tests: `npm run test -- tests/integration`
2. Run live mode tests: `INTEGRATION_TEST_LLM=true npm run test -- tests/integration`
3. Verify API routes still work: `npm run dev` + manual testing
4. Run full test suite: `npm run test:all`

---

## Next Steps

1. **Decision Required:** Confirm Option 1 (Static Imports) - recommended based on analysis
2. **Implementation:** Convert 6 files from dynamic require to static import (30-60 min)
3. **Validation:** Run tests in both dry and live mode
4. **Cleanup:** Remove `describe.skip` from live test blocks

---

## Quick Reference: The Fix

For each affected file, replace:
```typescript
// Inside the method:
const { BookContextRequestParser } = require('@/shared/utils/request-parser/BookContextRequestParser');
```

With:
```typescript
// At top of file:
import { BookContextRequestParser } from '@/shared/utils/request-parser/BookContextRequestParser';

// Then remove the require() line from inside the method
```

---

*Created: 2025-12-27*
*Branch: feature/integration-tests-live-mode-analysis*
