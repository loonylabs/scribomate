# Mobile Layout

Sidepanel collapse, master-detail push for ExportStudio, gallery-grid rules below the `lg` breakpoint.

**When to read this:** working on responsive layouts, sidepanel tabs, ExportStudio navigation, or anything that needs to behave differently on mobile vs. desktop.

---

## Mobile breakpoint = `lg` (1024 px)

`LAYOUT_CONFIG.mobileBreakpoint` is `1024` (was `768` pre-refactor).

Below this width:

- `useTwoColumnCollapse` automatically collapses the right panel.
- `UnifiedSidepanel` can hide the TabBar per tab.

Desktop (≥ 1024 px) is **pixel-identical** to before the refactor — all changes are additive `lg:`-prefixed variants.

---

## TabBar suppression on mobile

`TabConfig.hideTabsOnMobile?: boolean` — settable per tab config.

When `true` AND viewport `<lg` AND tab is active → TabBar is suppressed in `UnifiedSidepanel` (`shouldShowTabs = false`).

Currently set on:

- `export` in Whiteboard / StorySpark
- `exportPublishing` in SectionCreator

The respective tab content must then provide its own mobile navigation.

---

## Sidepanel collapse context

`useSidepanelCollapse()` in `src/components/layout/UnifiedSidepanel/UnifiedSidepanel.tsx` — React context that passes `onToggleCollapse` down to deeply nested tab content.

ExportStudio uses this for "Back → Left Column" without prop-drilling.

---

## ExportStudio master-detail push (`<lg`)

`ExportStudioContext` holds `mobileShowDetail` + `enterDetail()` / `exitDetail()`.

`setActiveView` automatically triggers `enterDetail`.

The Shell renders **either** the nav list **or** the detail via `hidden` / `flex lg:flex` toggling.

`MobileBackHeader` (`src/components/shared/ExportStudio/shared/MobileBackHeader.tsx`) is the `lg:hidden` header in both levels.

---

## Gallery grids in detail views

Use `grid-cols-1 lg:grid-cols-N` — vertical stack on mobile, multi-column on desktop. Examples: moment images, character cards.

**Never use `md:` / `sm:` intermediate breakpoints for gallery grids** — they would re-squeeze content at 768–1023 px, defeating the purpose of the `lg` breakpoint shift.

---

## Files touched by this pattern

| File | Role |
|---|---|
| `src/lib/config/layout.config.ts` | `LAYOUT_CONFIG.mobileBreakpoint = 1024` |
| `src/components/layout/UnifiedSidepanel/UnifiedSidepanel.tsx` | TabBar suppression + collapse context |
| `src/components/layout/hooks/useTwoColumnCollapse.ts` | Auto-collapse right panel |
| `src/components/shared/ExportStudio/shared/MobileBackHeader.tsx` | Mobile back navigation |
| `src/components/shared/MultiVoiceEditor/MultiVoiceEditorCore.tsx` | Mobile media-query consumer |
