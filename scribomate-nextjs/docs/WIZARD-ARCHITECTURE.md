# Wizard Architecture

Multi-step wizards (Book Creator, Section Creator) share a common layout pattern.

## Layout

```
┌─────────────────────────────────────────────────────────────┐
│  HEADER (constant) - Navigation, branding                   │
├─────────────────────────────┬───────────────────────────────┤
│                             │                               │
│  LEFT COLUMN (Step)         │  RIGHT COLUMN (Sidepanel)     │
│  ═══════════════════        │  ════════════════════════     │
│                             │                               │
│  ┌───────────────────┐      │  Shows overall progress of    │
│  │ CommandInput      │      │  ALL steps (collapsible       │
│  │ (Prompt + Model)  │      │  panels with StepIndicator)   │
│  └───────────────────┘      │                               │
│                             │  - Step 1 ✓                   │
│  ┌───────────────────┐      │  - Step 2 ✓                   │
│  │ Action Bar        │      │  - Step 3 ← current           │
│  │ (e.g. Add All)    │      │  - Step 4                     │
│  └───────────────────┘      │                               │
│                             │                               │
│  ┌───────────────────┐      │                               │
│  │ Results           │      │                               │
│  │ (EntityCards)     │      │                               │
│  └───────────────────┘      │                               │
│                             │                               │
│  ▲ THIS IS A "STEP" ▲       │  ▲ THIS IS "SIDEPANEL" ▲      │
│                             │                               │
└─────────────────────────────┴───────────────────────────────┘
```

**Definitions:**
- **Step** = Left column content only (CommandInput + Results). Changes per wizard phase.
- **Sidepanel** = Right column. Persistent, shows all steps' progress.
- **Header** = Top bar. Constant across all steps.

## Core Files

| File | Purpose |
|------|---------|
| `src/components/shared/wizards/WizardStepContainer.tsx` | Generic step wrapper (CommandInput + actionBar + Results + EmptyState) |
| `src/components/shared/wizards/AddAllActionBar.tsx` | "Add All" button for multi-select steps (Characters, Sections) |
| `src/lib/hooks/wizard/useWizard.ts` | Generic wizard hook (navigation, loading, error, persistence) |
| `src/lib/hooks/useAutoFoldSidepanel.ts` | Auto-fold sidepanel panels on selection |
| `src/lib/config/wizard/index.ts` | Central export for all wizard configs |
| `src/lib/config/wizard/bookCreator.config.ts` | Book Creator steps, config, stepToUseCase mapping |
| `src/lib/config/wizard/sectionCreator.config.ts` | Section Creator steps, config, stepToUseCase mapping |
| `src/lib/config/wizard/registry.ts` | WIZARD_REGISTRY + helper functions (getNextStep, isValidStep) |
| `src/lib/config/wizard/types.ts` | WizardStepConfig, WizardDefinition interfaces |
| `src/components/shared/CommandInput.tsx` | Prompt input with model selector, collapsible header |
| `src/components/shared/cards/EntityCard.tsx` | Generic entity card using ENTITY_REGISTRY config |
| `src/components/shared/panels/StepIndicator.tsx` | Numbered circle (green=done, violet ring=active) |
| `src/components/shared/panels/GenericEntityPanel.tsx` | Sidepanel entity display with view/edit modes |
| `src/components/layout/TwoColumnLayout.tsx` | Left/right column container with auto-collapse |
| `src/lib/config/entities/index.ts` | ENTITY_REGISTRY - central entity configurations |

## Auto-Fold Behavior

When the user selects a result in the left column, the sidepanel automatically responds:
- The corresponding step panel **expands**
- All other step panels **collapse**
- For multi-select steps (Characters, Sections): All items within the step are expanded

Coordinated via `useAutoFoldSidepanel` hook, integrated in selection handlers (`handleSelect`, `handleSelectBeat`, etc.).
