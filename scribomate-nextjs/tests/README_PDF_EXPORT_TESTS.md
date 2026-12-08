# PDF Export Tests

Test suite for the PDF Export feature (v1.0).

## Test Structure

```
tests/
├── unit/
│   ├── services/
│   │   └── pdfExport.service.test.ts    # Service logic tests
│   ├── hooks/
│   │   └── useExportPDF.test.ts         # Hook state management tests
│   └── components/
│       └── PDFExportButton.test.tsx     # Component rendering tests
├── api/
│   └── exports/
│       └── initiate.test.ts             # API endpoint tests
└── e2e/
    └── exports/
        └── export-pdf.e2e.ts            # End-to-end workflow tests
```

## Running Tests

### All Tests
```bash
npm run test:all
```

### Unit Tests Only
```bash
npm run test:unit
```

### API Tests Only
```bash
npm run test:api
```

### E2E Tests Only
```bash
npm run test:e2e
```

### With Coverage
```bash
npm run test:coverage
```

## Test Coverage

### Service Tests (`pdfExport.service.test.ts`)
- ✅ PDF generation with Puppeteer
- ✅ PDF validation (magic bytes)
- ✅ Upload to Supabase Storage
- ✅ HTML template generation
- ✅ Content prioritization (rewrite > draft)
- ✅ File size estimation
- ✅ Error handling (book not found, upload failure)

### Hook Tests (`useExportPDF.test.ts`)
- ✅ Initial state
- ✅ exportPDF() API call
- ✅ Realtime subscription
- ✅ localStorage persistence
- ✅ 409 Conflict handling
- ✅ Error state management
- ✅ Retry functionality
- ✅ Cleanup on unmount

### Component Tests (`PDFExportButton.test.tsx`)
- ✅ Idle state rendering
- ✅ Click handler
- ✅ (Add more as needed)

### API Tests (`initiate.test.ts`)
- ✅ 200 Success response
- ✅ 400 Invalid input
- ✅ 409 Export in progress
- ✅ (Mock-based, enhance for integration)

### E2E Tests (`export-pdf.e2e.ts`)
- ✅ Happy path (export → download)
- ✅ Loading state visibility
- ✅ Retry after failure
- ✅ State persistence across refresh
- ⚠️ **Note:** E2E tests are skeleton - implement selectors based on final UI

## TODO: Complete E2E Tests

The E2E tests are currently **skeletons with placeholders**. To complete them:

1. **Update selectors** based on actual UI:
   ```typescript
   // Replace placeholders like:
   await page.click('text=Export as PDF');

   // With actual selectors:
   await page.click('[data-testid="pdf-export-button"]');
   ```

2. **Implement login flow**:
   ```typescript
   test.beforeEach(async ({ page }) => {
     // Add your actual auth flow here
     await page.goto('http://localhost:3000');
     // ... login steps
   });
   ```

3. **Add assertions**:
   ```typescript
   // Replace placeholder:
   expect(true).toBe(true);

   // With real assertions:
   await expect(page.locator('[data-testid="pdf-status"]')).toContainText('PDF Ready!');
   ```

4. **Test PDF download**:
   ```typescript
   const downloadPromise = page.waitForEvent('download');
   await page.click('[data-testid="download-pdf-button"]');
   const download = await downloadPromise;

   // Verify file
   expect(download.suggestedFilename()).toMatch(/\.pdf$/);
   ```

## Mocking Strategy

### Unit Tests
- **Puppeteer**: Mocked to return test PDF buffer
- **Supabase**: Mocked for database/storage operations
- **Realtime**: Mocked channel subscriptions

### API Tests
- **Supabase Auth**: Mocked authenticated user
- **Database**: Mocked queries/inserts
- **PDF Service**: Mocked size estimation

### E2E Tests
- **Real browser**: Uses Playwright
- **Mock failures**: Via `page.route()` for error scenarios
- **Real API**: Tests actual endpoints (requires running server)

## Known Limitations

1. **Puppeteer Tests**: Mock-based, not testing actual PDF rendering
2. **E2E Tests**: Skeleton only - needs UI selectors
3. **API Tests**: Mock-based, not integration tests
4. **Realtime**: Mocked, not testing actual Supabase Realtime

## Improving Tests

To reach 100% coverage:

1. **Add Component Tests**:
   - PDFExportStatus (all states)
   - PDFExportError (error cases, collapsible)
   - ExportPublishingView (integration)

2. **Add Integration Tests**:
   - Real Supabase calls (test database)
   - Real Puppeteer rendering (CI/CD)

3. **Complete E2E Tests**:
   - Add data-testid attributes to components
   - Implement all placeholder tests
   - Add visual regression tests (optional)

## Running Tests in CI/CD

### GitHub Actions Example
```yaml
- name: Run Unit Tests
  run: npm run test:unit

- name: Run API Tests
  run: npm run test:api

- name: Run E2E Tests
  run: |
    npm run build
    npm run start &
    npm run test:e2e
```

### Required Environment Variables
```bash
NEXT_PUBLIC_SUPABASE_URL=test-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=test-key
SUPABASE_SERVICE_ROLE_KEY=test-service-key
```

## Debugging Tests

### Verbose Output
```bash
npm run test:unit -- --reporter=verbose
```

### Watch Mode
```bash
npm run test:unit -- --watch
```

### E2E Debug Mode
```bash
npm run test:e2e:headed  # Opens browser
npm run test:e2e:ui      # Playwright UI mode
```

## Contributing

When adding new features:

1. Write tests FIRST (TDD)
2. Ensure >80% coverage
3. Update this README
4. Run `npm run test:all` before committing

---

**Last Updated:** 2026-01-01
**Feature Version:** PDF Export v1.0
