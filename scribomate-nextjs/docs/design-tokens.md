# Design Tokens - Scribomate Design System

## Overview

This document describes the centralized design token system for Scribomate. All design decisions (colors, typography, spacing, shadows, animations) are now managed in a single source of truth.

**Files:**
- `src/design-system/tokens.ts` - TypeScript definitions (Single Source of Truth)
- `src/design-system/tokens.css` - CSS Variables for runtime theming
- `tailwind.config.ts` - Tailwind configuration using tokens
- `src/app/globals.css` - Global styles importing tokens

---

## Token Hierarchy

Tokens are organized in three levels:

```
┌─────────────────────────────────────────────────────────────┐
│ PRIMITIVES (Raw values)                                     │
│ - color-violet-600, color-gray-200, etc.                   │
│ - Used directly OR referenced by semantic tokens            │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│ SEMANTIC (Named with meaning)                               │
│ - --color-primary, --color-success, --color-border, etc.   │
│ - Light/Dark mode aware via CSS variables                  │
│ - Used in most components                                   │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│ COMPONENT (Specific to components)                          │
│ - button.primary.bg, card.light.border, etc.               │
│ - TypeScript only, for design consistency                  │
└─────────────────────────────────────────────────────────────┘
```

---

## Color Tokens

### Primitive Colors

Located in `tokens.ts`, available in Tailwind via `...primitiveColors`:

```typescript
// Available color families:
violet, cyan, pink, emerald, red, amber, gray, slate, black, white

// Usage in Tailwind:
className="bg-violet-700 text-emerald-600 border border-gray-200"
```

### Semantic Colors

Available as CSS variables (light/dark aware):

```css
/* Light Mode (automatic) */
--color-background: #ffffff
--color-surface: #f9fafb
--color-text-primary: #111827
--color-primary: #8b5cf6
--color-success: #16a34a
--color-danger: #dc2626
--color-warning: #f59e0b

/* Dark Mode (automatic with .dark class) */
--color-background: #020617
--color-surface: #0f172a
--color-text-primary: #f1f5f9
--color-primary: #8b5cf6
--color-success: #22c55e
--color-danger: #ef4444
--color-warning: #f59e0b
```

### Using Colors

**Option 1: CSS Variables (Light/Dark Mode Aware)**
```tsx
// Automatically switches between light and dark mode
className="bg-[var(--color-background)] text-[var(--color-text-primary)]"

// Or use semantic color Tailwind classes
className="bg-background text-text-primary"
```

**Option 2: Primitive Color Classes (Fixed)**
```tsx
// Always uses the specified color, doesn't respond to dark mode
className="bg-violet-700 text-emerald-600"
```

**Option 3: TypeScript Token Import (for component-level logic)**
```tsx
import { semanticColors } from '@/design-system/tokens';

const cardBg = semanticColors.light.card; // #ffffff
```

---

## Typography Tokens

### Font Families

```typescript
// Available in Tailwind:
font-sans   // Inter (default)
font-serif  // Lora

// Via CSS variables:
font-family: var(--font-family-sans);
font-family: var(--font-family-serif);
```

### Font Sizes

```typescript
// Defined in tokens.ts and available in Tailwind:
text-xs   // 12px
text-sm   // 14px
text-base // 16px (default)
text-lg   // 18px
text-xl   // 20px
text-2xl  // 24px
text-3xl  // 30px
text-4xl  // 36px

// With line-height (via CSS variables):
--font-size-base: 16px
--line-height-base: 24px
```

### Font Weights

```typescript
// Via CSS variables:
--font-weight-normal: 400
--font-weight-medium: 500
--font-weight-semibold: 600
--font-weight-bold: 700

// In Tailwind:
font-normal       // 400
font-medium       // 500
font-semibold     // 600
font-bold         // 700
```

### Example Usage

```tsx
<h1 className="font-serif text-3xl font-bold text-text-primary">
  Heading
</h1>

<p className="font-sans text-base font-normal text-text-secondary">
  Body text
</p>

<span className="text-xs font-medium text-text-muted">
  Helper text
</span>
```

---

## Spacing Tokens

All spacing values defined in tokens:

```typescript
--spacing-1: 4px
--spacing-2: 8px
--spacing-3: 12px
--spacing-4: 16px
--spacing-6: 24px
--spacing-8: 32px
// ... and more

// In Tailwind (standard):
p-1, p-2, p-3, p-4, p-6, p-8
m-1, m-2, m-3, m-4, m-6, m-8
gap-1, gap-2, gap-3, gap-4, gap-6, gap-8
space-y-1, space-y-2, space-y-3, space-y-4, space-y-6, space-y-8
```

### Common Patterns

```tsx
// Container padding
className="p-4 sm:p-6 lg:p-8"

// Content spacing
className="space-y-3"

// Flex gaps
className="flex gap-4"

// Grid gaps
className="grid gap-4 md:gap-6"
```

---

## Border Radius Tokens

```typescript
--border-radius-none: 0px
--border-radius-sm: 4px
--border-radius-md: 6px
--border-radius-lg: 8px (common for cards/inputs)
--border-radius-xl: 12px
--border-radius-2xl: 16px
--border-radius-full: 9999px (circles)

// In Tailwind:
rounded-none, rounded-sm, rounded-md, rounded-lg, rounded-xl, rounded-2xl, rounded-full
```

### Example Usage

```tsx
{/* Card with standard radius */}
<div className="rounded-lg border border-border bg-card p-4">
  {content}
</div>

{/* Button with slightly smaller radius */}
<button className="rounded-md bg-primary px-4 py-2 text-white">
  Click me
</button>

{/* Circle avatar */}
<div className="h-10 w-10 rounded-full bg-violet-200">
  {initials}
</div>
```

---

## Shadow Tokens

### Light Mode Shadows

```typescript
--shadow-none: none
--shadow-xs: 0 1px 2px 0 rgba(0, 0, 0, 0.05)
--shadow-sm: subtle shadow
--shadow-md: medium shadow
--shadow-lg: large shadow
--shadow-xl: extra large shadow
```

### Glow Effects

```typescript
// Available for specific colors:
glow-primary  // Purple glow (default)
glow-secondary // Cyan glow
glow-accent   // Pink glow

// Usage in CSS:
box-shadow: var(--glow-primary);
transition: box-shadow var(--animation-duration-base) var(--animation-timing-out);
```

### Example Usage

```tsx
{/* Card with shadow */}
<div className="rounded-lg bg-white shadow-sm hover:shadow-md transition-shadow">
  {content}
</div>

{/* Glowing element */}
<div className="glow-primary">
  Glowing content
</div>
```

---

## Animation Tokens

### Duration

```typescript
--animation-duration-fast: 100ms
--animation-duration-base: 200ms (default)
--animation-duration-slow: 300ms
--animation-duration-slower: 500ms
```

### Timing Functions

```typescript
--animation-timing-linear: linear
--animation-timing-in: cubic-bezier(0.4, 0, 1, 1)
--animation-timing-out: cubic-bezier(0, 0, 0.2, 1)
--animation-timing-in-out: cubic-bezier(0.4, 0, 0.2, 1)
```

### Predefined Animations

```typescript
// In Tailwind:
animate-spin       // 1s rotation
animate-float      // 6s floating
animate-glow       // 2s glow effect
animate-fade-in    // 0.2s fade in
animate-scale-in   // 0.2s scale in
animate-morph      // 6s blob morphing
animate-pulse-ring // 2s ring pulse (step indicators)
animate-pulse-subtle // 2s subtle pulse
animate-pulse-slow // 3s slow pulse
animate-blob       // 7s blob animation
```

### Example Usage

```tsx
{/* Spinning loader */}
<div className="animate-spin">
  <Loader className="w-6 h-6" />
</div>

{/* Fade in animation */}
<div className="animate-fade-in">
  Content appears
</div>

{/* Custom transition */}
<div className="transition-all duration-300 ease-out">
  Hover or click me
</div>
```

---

## Component-Level Tokens

Predefined combinations for common components (TypeScript only):

```typescript
import { componentTokens } from '@/design-system/tokens';

// Button variants
componentTokens.button.primary.light
componentTokens.button.secondary.dark
componentTokens.button.ghost

// Card styling
componentTokens.card.light.bg
componentTokens.card.dark.border

// Input styling
componentTokens.input.light.focus
componentTokens.input.dark.placeholder
```

---

## Importing Tokens

### Recommended: CSS Variables (for most components)

```tsx
// Automatically light/dark aware
className="bg-[var(--color-background)] text-[var(--color-text-primary)]"

// Or use semantic classes
className="bg-background text-text-primary"
```

### For Logic: TypeScript Import

```tsx
import tokens from '@/design-system/tokens';
// or
import { primitiveColors, semanticColors } from '@/design-system/tokens';

const primaryColor = semanticColors.light.primary;
```

### For Tailwind Classes

```tsx
// Primitive colors (no mode switching)
className="bg-violet-700 text-gray-900"

// Semantic via CSS variables in Tailwind
className="bg-background text-text-primary"
```

---

## Light/Dark Mode

The system automatically handles light and dark mode switching:

```tsx
// Component automatically uses correct colors
<div className="bg-background text-text-primary">
  This component is light/dark aware!
</div>

// In dark mode, CSS variables are automatically overridden:
// Light:  --color-background = #ffffff
// Dark:   --color-background = #020617
```

---

## Migration Guide

### Old Way ❌
```tsx
// Hard-coded colors
className="bg-white dark:bg-slate-900 text-black dark:text-white"

// Inconsistent spacing
className="p-4 md:p-6 lg:p-10"

// Magic numbers
style={{ color: '#8b5cf6', fontSize: '16px' }}
```

### New Way ✅
```tsx
// Using semantic tokens
className="bg-background text-text-primary"

// Consistent spacing
className="p-4 md:p-6 lg:p-8"

// Using token imports
import tokens from '@/design-system/tokens';
const color = tokens.colors.semantic.light.primary;
```

---

## Common Patterns

### Card Component

```tsx
<div className="rounded-lg border border-border bg-card p-4 shadow-sm hover:shadow-md transition-shadow">
  {content}
</div>
```

### Button Component

```tsx
<button className="rounded-lg bg-primary px-4 py-2 font-medium text-white transition-all duration-200 hover:opacity-90 disabled:opacity-50">
  Click me
</button>
```

### Input Component

```tsx
<input
  className="rounded-lg border border-border bg-background px-3 py-2 text-text-primary placeholder-text-muted focus:border-primary focus:outline-none"
  placeholder="Enter text..."
/>
```

### Text Stack

```tsx
<div className="space-y-2">
  <h2 className="font-serif text-2xl font-semibold text-text-primary">Heading</h2>
  <p className="text-base text-text-secondary">Description</p>
  <span className="text-xs text-text-muted">Helper text</span>
</div>
```

---

## Best Practices

1. **Use Semantic Colors** - Always prefer semantic colors over primitives for UI components
2. **CSS Variables for Dynamic Values** - Use CSS variables when color needs to respond to theme
3. **Tailwind Classes for Static Colors** - Use Tailwind classes for fixed colors (like brand colors)
4. **Consistent Spacing** - Stick to the spacing scale, avoid arbitrary values
5. **Animation Duration** - Use predefined durations for consistency
6. **Document Custom Colors** - If you must use a custom color, document why
7. **Test Both Modes** - Always test components in light AND dark mode

---

## Troubleshooting

### Colors Not Changing in Dark Mode

```tsx
// ❌ Won't work
className="bg-white"  // Always white, never dark

// ✅ Will work
className="bg-background"  // Responds to dark mode
```

### Arbitrary Values

```tsx
// Try to avoid
className="bg-[#f0f0f0]"  // Breaks design consistency

// Use tokens instead
className="bg-surface"  // Consistent with design system
```

### TypeScript Imports for Runtime Logic

```tsx
// Good for component logic
import { semanticColors } from '@/design-system/tokens';
const bgColor = semanticColors.light.card;
```

---

## Resources

- **Tailwind Documentation**: https://tailwindcss.com/docs
- **CSS Variables**: https://developer.mozilla.org/en-US/docs/Web/CSS/--*
- **Dark Mode Guide**: https://tailwindcss.com/docs/dark-mode

---

## Questions?

If you have questions about the design system or tokens, check:
1. This documentation
2. `src/design-system/tokens.ts` - source of truth
3. `src/design-system/tokens.css` - CSS variables
4. Existing components for examples
