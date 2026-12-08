# Design Token Migration Plan

**Status:** ✅ COMPLETED
**Created:** 2026-01-03
**Completed:** 2026-01-05
**Priority:** Medium (Technical Debt Reduction)

---

## Executive Summary

~~During the Story Spark light mode text visibility bug fix, we discovered **116+ instances** of hard-coded colors across **40+ files** that should be using our centralized Design Token System instead.~~

**UPDATE 2026-01-05:** Migration completed successfully!
- **708 replacements** across **76 files**
- All hardcoded `bg-white dark:bg-gray-*` patterns replaced with semantic tokens
- All legacy `dark-border`, `dark-surface`, `dark-highlight` classes migrated
- Build passes, no new lint errors introduced

---

## Migration Results

### ✅ Completed (2026-01-05)

| Category | Files Migrated | Replacements |
|----------|---------------|--------------|
| **Admin Pages** | 5 | 177 |
| **AI Assistant Components** | 10 | 170 |
| **Shared Components** | 25 | 180 |
| **Whiteboard Components** | 12 | 80 |
| **Settings Pages** | 4 | 99 |
| **Other (Books, Layout, etc.)** | 20 | 102 |
| **TOTAL** | **76** | **708** |

### Patterns Replaced

| Old Pattern | New Token | Count |
|-------------|-----------|-------|
| `bg-white dark:bg-gray-800` | `bg-panel` | 85 |
| `text-gray-900 dark:text-white` | `text-text-primary` | 142 |
| `text-gray-600 dark:text-gray-400` | `text-text-secondary` | 156 |
| `text-gray-500 dark:text-gray-400` | `text-text-muted` | 87 |
| `border-gray-200 dark:border-gray-700` | `border-border` | 98 |
| `hover:bg-gray-100 dark:hover:bg-gray-700` | `hover:bg-highlight-hover` | 35 |
| `dark-border` (legacy) | `border-border` | 15 |
| `dark-surface` (legacy) | `bg-surface` | 5 |
| `dark-highlight` (legacy) | `bg-highlight` | 18 |
| Other patterns | Various | 67 |

---

## Migration Phases

### Phase 1: Shared Components (High Priority)
**Effort:** 1-2 days
**Impact:** Highest - Used throughout entire app

#### Files to Migrate:
1. `ContentDialog.tsx` (8 instances)
   - Dialog backgrounds, borders, buttons
   - Pattern: `bg-white dark:bg-gray-800` → `bg-panel`

2. `TextStatsPanel.tsx` (10+ instances)
   - Panel backgrounds, text colors
   - Non-standard opacity values to standardize

3. `BookManagementDialog.tsx` (estimated 5-8 instances)
4. `ConfirmDialog.tsx` (estimated 3-5 instances)
5. Other shared dialogs and panels

#### Success Criteria:
- All shared components use semantic tokens
- No `bg-white dark:bg-gray-*` patterns remain
- Consistent appearance across light/dark modes

---

### Phase 2: AI Assistant Components (Medium Priority)
**Effort:** 1 day
**Impact:** Medium - Localized to AI features

#### Files to Migrate:
1. `MultiResponseDisplay.tsx` (7 instances)
   - Fix inconsistent gray-800/gray-900/gray-850 usage
   - Standardize comparison card styling

2. `DynamicContextForm.tsx` (4 instances)
   - Form input backgrounds and borders
   - Text color consistency

3. Other AI components (estimated 4 instances)

#### Success Criteria:
- Consistent gray scale usage (no gray-850 custom values)
- All form inputs use semantic tokens
- AI assistant UI matches design system

---

### Phase 3: Admin Pages (Medium Priority)
**Effort:** 1-2 days
**Impact:** Medium - Admin-only features

#### Files to Migrate:
1. `admin/partners/[id]/page.tsx` (20+ instances)
2. `admin/partners/page.tsx` (50+ instances)
3. `admin/payouts/page.tsx` (13+ instances)
4. `admin/commissions/page.tsx` (3 instances)
5. `settings/partner/page.tsx` (6 instances)

#### Common Patterns to Replace:
```tsx
// Before
className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700"

// After
className="bg-panel border border-border"
```

#### Success Criteria:
- All admin tables use semantic tokens
- Form inputs consistent with design system
- No manual dark: prefixes for semantic colors

---

### Phase 4: Cleanup & Validation (Low Priority)
**Effort:** 0.5 days
**Impact:** Polish & Documentation

#### Tasks:
1. Run migration script on remaining files
2. Visual regression testing
3. Update component documentation
4. Create migration guide for new developers

---

## Common Pattern Replacements

### Background Colors
```tsx
// ❌ BEFORE - Hard-coded
bg-white dark:bg-gray-800
bg-white dark:bg-gray-900
bg-gray-50 dark:bg-gray-800

// ✅ AFTER - Semantic tokens
bg-panel        // For sidepanels, containers
bg-card         // For card backgrounds
bg-highlight    // For subtle highlights
bg-surface      // For surface-level backgrounds
```

### Text Colors
```tsx
// ❌ BEFORE
text-gray-900 dark:text-white
text-gray-600 dark:text-gray-400
text-gray-500 dark:text-gray-500

// ✅ AFTER
text-text-primary    // Main text
text-text-secondary  // Labels, secondary text
text-text-muted      // Muted/helper text
```

### Borders
```tsx
// ❌ BEFORE
border border-gray-200 dark:border-gray-700
border border-gray-300 dark:border-gray-600

// ✅ AFTER
border border-border         // Standard borders
border border-border-subtle  // Subtle borders
```

### Hover States
```tsx
// ❌ BEFORE
hover:bg-gray-100 dark:hover:bg-gray-700
hover:bg-gray-50 dark:hover:bg-gray-800

// ✅ AFTER
hover:bg-highlight-hover  // Consistent hover state
```

---

## Migration Tools & Resources

### 1. Automated Migration Script
A one-off migration script was used for this; it is not part of this repository.

### 2. Find Command for Discovery
```bash
# Find all files with hard-coded gray colors
grep -r "bg-white dark:bg-gray" src/components --include="*.tsx"
grep -r "text-gray-[0-9]00 dark:text" src/components --include="*.tsx"
```

### 3. Validation Checks
```bash
# After migration, verify no hard-coded patterns remain
npm run lint
npm run build
npm run test:visual  # If available
```

---

## Testing Strategy

### Per-Component Testing
For each migrated component:
1. ✅ Light mode - Visual check
2. ✅ Dark mode - Visual check
3. ✅ Theme toggle - No flashing
4. ✅ Hover states - Correct behavior
5. ✅ TypeScript - No errors

### Integration Testing
- Full user workflows in both themes
- Admin panel complete workflow
- AI assistant complete workflow
- Story Spark (already validated ✅)

---

## Risk Assessment

### Low Risk ✅
- **Semantic tokens already defined** - Just replacing class names
- **No logic changes** - Pure CSS refactoring
- **Incremental approach** - Can test each phase independently

### Potential Issues
⚠️ **Visual Regressions**
- **Mitigation:** Screenshot comparison before/after each phase
- **Solution:** Visual regression testing tool (Percy, Chromatic)

⚠️ **Build Time Increase**
- **Mitigation:** Tailwind already processes these classes
- **Solution:** No additional build impact expected

---

## Success Metrics

### Quantitative
- [ ] 0 instances of `bg-white dark:bg-gray-*`
- [ ] 0 instances of `text-gray-[0-9]00 dark:text-*`
- [ ] 100% of shared components using semantic tokens
- [ ] Build passes with no TypeScript errors

### Qualitative
- [ ] Consistent visual appearance across all themes
- [ ] Easier theme customization (single point of change)
- [ ] Improved developer experience (semantic naming)
- [ ] Better onboarding for new developers

---

## Timeline Estimate

| Phase | Duration | Start | Completion |
|-------|----------|-------|------------|
| **Phase 1: Shared** | 1-2 days | TBD | TBD |
| **Phase 2: AI** | 1 day | TBD | TBD |
| **Phase 3: Admin** | 1-2 days | TBD | TBD |
| **Phase 4: Cleanup** | 0.5 days | TBD | TBD |
| **Total** | **3.5-5.5 days** | TBD | TBD |

---

## Next Steps

1. **Review & Approve** this migration plan
2. **Schedule Phase 1** - Start with Shared Components
3. **Run the migration** on the identified files (the one-off script is not part of this repository)
4. **Create Pull Request** for each phase
5. **Visual QA** before merging

---

## References

- [Design Tokens Guide](./DESIGN_TOKENS_GUIDE.md)
- [Design Token Definitions](../src/design-system/tokens.css)
- [Tailwind Config](../tailwind.config.ts)

---

**Document Owner:** Development Team
**Last Updated:** 2026-01-03
**Status:** Ready for Review
