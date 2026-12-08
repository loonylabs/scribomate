# Design Tokens Developer Guide

**Version:** 1.0
**Last Updated:** 2026-01-03
**Audience:** Frontend Developers

---

## Table of Contents

1. [What are Design Tokens?](#what-are-design-tokens)
2. [Why Use Design Tokens?](#why-use-design-tokens)
3. [Available Tokens](#available-tokens)
4. [Usage Guide](#usage-guide)
5. [Common Patterns](#common-patterns)
6. [Migration from Hard-Coded Colors](#migration-from-hard-coded-colors)
7. [Best Practices](#best-practices)
8. [Troubleshooting](#troubleshooting)

---

## What are Design Tokens?

Design tokens are **semantic, centrally-defined variables** for colors, spacing, typography, and other design properties. They replace hard-coded values with meaningful names.

### Example:

```tsx
// ❌ BAD - Hard-coded colors
<div className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">
  Hello World
</div>

// ✅ GOOD - Semantic design tokens
<div className="bg-panel text-text-primary">
  Hello World
</div>
```

**Why is this better?**
- ✅ **Semantic naming** - `text-text-primary` tells you *what* it is, not *how* it looks
- ✅ **Automatic theme support** - Works in light/dark mode without manual `dark:` prefixes
- ✅ **Single source of truth** - Change theme colors in one place ([tokens.css](../src/design-system/tokens.css))
- ✅ **Consistent UI** - Entire app uses same color palette

---

## Why Use Design Tokens?

### Benefits for Development

1. **Faster Development**
   - No need to remember specific gray values
   - No manual dark mode variants for semantic colors
   - Auto-completion in IDE shows available tokens

2. **Easier Maintenance**
   - Theme changes in one file ([tokens.css](../src/design-system/tokens.css))
   - No searching through 100+ components
   - Reduced merge conflicts

3. **Better Collaboration**
   - Designers and developers speak the same language
   - Design system enforced by code
   - New developers onboard faster

### Example: Theme Change

**Without Design Tokens:**
```bash
# Need to update 116+ files manually
src/components/Dialog.tsx: bg-white dark:bg-gray-800
src/components/Panel.tsx: bg-white dark:bg-gray-800
src/components/Card.tsx: bg-white dark:bg-gray-800
# ... 113 more files
```

**With Design Tokens:**
```css
/* Change ONCE in tokens.css */
.dark {
  --color-panel: #1a1a1a; /* Changed from #0A0A0A */
}
/* All 116 components update automatically! */
```

---

## Available Tokens

### Background Colors

| Token | Light Mode | Dark Mode | Usage |
|-------|------------|-----------|-------|
| `bg-background` | #ffffff | #050505 | Main page background |
| `bg-surface` | #ffffff | #121212 | Surface-level backgrounds |
| `bg-panel` | #f9fafb | #0A0A0A | **Sidepanels, containers** |
| `bg-card` | #ffffff | #121212 | Card backgrounds |
| `bg-highlight` | #f3f4f6 | #18181b | **Subtle highlights** |
| `bg-highlight-hover` | #e5e7eb | rgba(255,255,255,0.05) | **Hover states** |

### Text Colors

| Token | Light Mode | Dark Mode | Usage |
|-------|------------|-----------|-------|
| `text-text-primary` | #111827 | #f3f4f6 | **Main body text** |
| `text-text-secondary` | #374151 | #9ca3af | **Labels, secondary text** |
| `text-text-muted` | #6b7280 | #6b7280 | **Helper text, placeholders** |
| `text-text-inverse` | #ffffff | #050505 | Inverted text (rare) |
| `text-text-on-primary` | #ffffff | #ffffff | **Text on colored buttons** |

### Border Colors

| Token | Light Mode | Dark Mode | Usage |
|-------|------------|-----------|-------|
| `border-border` | #e5e7eb | #27272A | **Standard borders** |
| `border-border-subtle` | #f3f4f6 | rgba(39,39,42,0.5) | Subtle/divider borders |

### Brand Colors

| Token | Value | Usage |
|-------|-------|-------|
| `bg-primary` | #8b5cf6 | Primary brand color (violet) |
| `bg-secondary` | #06b6d4 | Secondary brand color (cyan) |
| `bg-accent` | #ec4899 | Accent color (pink) |

### Status Colors

| Token | Light Mode | Dark Mode | Usage |
|-------|------------|-----------|-------|
| `text-success` | #16a34a | #10b981 | Success messages |
| `text-danger` | #dc2626 | #ef4444 | Error messages |
| `text-warning` | #f59e0b | #f59e0b | Warning messages |
| `text-info` | #0891b2 | #06b6d4 | Info messages |

---

## Usage Guide

### Basic Example

```tsx
import React from 'react';

export function MyComponent() {
  return (
    <div className="bg-panel border border-border rounded-lg p-4">
      <h2 className="text-text-primary text-lg font-bold mb-2">
        Title
      </h2>
      <p className="text-text-secondary text-sm">
        This is a description using semantic design tokens.
      </p>
      <button className="mt-4 bg-primary text-text-on-primary px-4 py-2 rounded hover:bg-highlight-hover">
        Click Me
      </button>
    </div>
  );
}
```

### Hover States

```tsx
// ✅ GOOD - Use semantic hover token
<button className="bg-highlight hover:bg-highlight-hover">
  Hover Me
</button>

// ❌ BAD - Hard-coded hover colors
<button className="bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700">
  Hover Me
</button>
```

### Conditional Styling

```tsx
// ✅ GOOD - Semantic tokens work great with conditionals
<div className={cn(
  'p-4 rounded-lg border',
  isActive
    ? 'bg-primary text-text-on-primary border-primary'
    : 'bg-panel text-text-primary border-border'
)}>
  Content
</div>
```

---

## Common Patterns

### 1. Cards & Panels

```tsx
<div className="bg-card border border-border rounded-lg p-6 shadow-sm">
  <h3 className="text-text-primary font-semibold mb-4">Card Title</h3>
  <p className="text-text-secondary">Card content goes here.</p>
</div>
```

### 2. Sidepanel Container

```tsx
<aside className="bg-panel border-l border-border h-full overflow-y-auto">
  <div className="p-4">
    <h2 className="text-text-primary font-bold">Sidepanel</h2>
  </div>
</aside>
```

### 3. Form Input

```tsx
<input
  type="text"
  className="w-full px-3 py-2 bg-highlight border border-border rounded-lg
             text-text-primary placeholder:text-text-muted
             focus:border-primary focus:outline-none"
  placeholder="Enter text..."
/>
```

### 4. Button with Hover

```tsx
<button className="px-4 py-2 bg-highlight border border-border rounded-lg
                   text-text-primary hover:bg-highlight-hover transition-colors">
  Click Me
</button>
```

### 5. Table Rows

```tsx
<tr className="border-b border-border hover:bg-highlight-hover">
  <td className="px-4 py-3 text-text-primary">Cell 1</td>
  <td className="px-4 py-3 text-text-secondary">Cell 2</td>
</tr>
```

---

## Migration from Hard-Coded Colors

### Decision Tree: Which Token to Use?

```
Is it background?
├─ Yes → Is it a panel/sidebar?
│  ├─ Yes → bg-panel
│  └─ No → Is it a card?
│     ├─ Yes → bg-card
│     └─ No → Is it a subtle highlight?
│        ├─ Yes → bg-highlight
│        └─ No → bg-surface or bg-background
└─ No → Is it text?
   ├─ Yes → Is it the main content?
   │  ├─ Yes → text-text-primary
   │  └─ No → Is it a label/secondary?
   │     ├─ Yes → text-text-secondary
   │     └─ No → text-text-muted
   └─ No → Is it a border?
      ├─ Yes → border-border
      └─ No → Check status/brand colors
```

### Common Replacements

| Hard-Coded | Design Token | Notes |
|------------|--------------|-------|
| `bg-white dark:bg-gray-800` | `bg-panel` | Most common |
| `bg-white dark:bg-gray-900` | `bg-panel` | Alternative dark variant |
| `bg-gray-50 dark:bg-gray-800` | `bg-highlight` | Subtle backgrounds |
| `text-gray-900 dark:text-white` | `text-text-primary` | Main text |
| `text-gray-600 dark:text-gray-400` | `text-text-secondary` | Labels |
| `text-gray-500` | `text-text-muted` | Helper text |
| `border-gray-200 dark:border-gray-700` | `border-border` | Borders |
| `hover:bg-gray-100 dark:hover:bg-gray-700` | `hover:bg-highlight-hover` | Hover states |

### Automated Migration

The original migration of the codebase to these tokens was done once with throwaway codemods
that are not part of this repository. For new code, apply the mapping table above by hand
(or write a small codemod from it).

---

## Best Practices

### ✅ DO

1. **Use semantic tokens for theme-aware colors**
   ```tsx
   <div className="bg-panel text-text-primary">
   ```

2. **Use primitive colors for brand/accent colors**
   ```tsx
   <div className="bg-violet-500 text-white">
   ```

3. **Combine tokens with Tailwind utilities**
   ```tsx
   <div className="bg-panel rounded-lg shadow-md p-4">
   ```

4. **Use cn() helper for conditional classes**
   ```tsx
   <div className={cn('bg-panel', isActive && 'border-primary')}>
   ```

### ❌ DON'T

1. **Don't mix hard-coded grays with tokens**
   ```tsx
   // ❌ BAD - Inconsistent
   <div className="bg-panel text-gray-600">
   ```

2. **Don't create custom dark: variants for semantic tokens**
   ```tsx
   // ❌ BAD - Semantic tokens handle this automatically
   <div className="text-text-primary dark:text-white">

   // ✅ GOOD - Just use the token
   <div className="text-text-primary">
   ```

3. **Don't use design tokens for one-off brand colors**
   ```tsx
   // ❌ BAD - Use primitive colors instead
   <div className="text-text-primary" style={{color: '#8b5cf6'}}>

   // ✅ GOOD - Use primitive violet
   <div className="text-violet-500">
   ```

---

## Troubleshooting

### "Token not working in dark mode"

**Problem:** Color doesn't change when switching themes

**Solution:** Make sure you're using the token correctly:
```tsx
// ❌ Wrong - Adding dark: prefix to semantic token
<div className="bg-panel dark:bg-gray-900">

// ✅ Correct - Token handles both modes
<div className="bg-panel">
```

---

### "Color looks wrong"

**Problem:** Expected different color

**Solution:** Check [tokens.css](../src/design-system/tokens.css) for actual values:
```css
/* tokens.css */
:root {
  --color-panel: #f9fafb; /* Light mode */
}
.dark {
  --color-panel: #0A0A0A; /* Dark mode */
}
```

---

### "Token not autocompleting"

**Problem:** IDE doesn't show token suggestions

**Solution:**
1. Check [tailwind.config.ts](../tailwind.config.ts) has the mapping
2. Restart TypeScript server (`Cmd/Ctrl + Shift + P` → "Restart TS Server")
3. Rebuild Tailwind IntelliSense cache

---

### "Build error: Unknown token"

**Problem:** `Error: Unknown utility: bg-highlight-hover`

**Solution:**
1. Token is defined in [tokens.css](../src/design-system/tokens.css)?
2. Token is mapped in [tailwind.config.ts](../tailwind.config.ts)?
3. Restart dev server: `npm run dev`

---

## Advanced Topics

### Creating New Tokens

**When to create a new token:**
- Color is used in 3+ places
- Color has semantic meaning ("error", "warning", etc.)
- Color varies between light/dark modes

**How to add:**

1. **Define in tokens.css:**
```css
/* tokens.css */
:root {
  --color-my-new-token: #value-light-mode;
}
.dark {
  --color-my-new-token: #value-dark-mode;
}
```

2. **Map in tailwind.config.ts:**
```ts
// tailwind.config.ts
colors: {
  'my-new-token': 'var(--color-my-new-token)',
}
```

3. **Use in components:**
```tsx
<div className="bg-my-new-token">
```

---

## Resources

- [Design Token Migration Plan](./DESIGN_TOKEN_MIGRATION_PLAN.md)
- [Token Definitions](../src/design-system/tokens.css)
- [Tailwind Config](../tailwind.config.ts)
- [Tailwind CSS Documentation](https://tailwindcss.com/docs)

---

## Quick Reference Card

Print this and keep at your desk! 📋

```
┌─────────────────────────────────────────────────────────┐
│          DESIGN TOKENS QUICK REFERENCE                  │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  BACKGROUNDS                                            │
│  • bg-panel          → Sidepanels, containers          │
│  • bg-card           → Cards                            │
│  • bg-highlight      → Subtle highlights                │
│  • bg-highlight-hover→ Hover states                     │
│                                                         │
│  TEXT                                                   │
│  • text-text-primary    → Main content                  │
│  • text-text-secondary  → Labels, headings             │
│  • text-text-muted      → Helper text                   │
│  • text-text-on-primary → Text on colored buttons       │
│                                                         │
│  BORDERS                                                │
│  • border-border     → Standard borders                 │
│                                                         │
│  STATUS                                                 │
│  • text-success      → ✓ Success                        │
│  • text-danger       → ✗ Errors                         │
│  • text-warning      → ⚠ Warnings                       │
│                                                         │
│  REMEMBER:                                              │
│  ✓ Semantic tokens auto-handle dark mode               │
│  ✗ Don't add dark: prefix to semantic tokens           │
│  → Check tokens.css for all available tokens            │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

---

**Happy Coding! 🎨**

If you have questions or suggestions, please update this guide or reach out to the team.
