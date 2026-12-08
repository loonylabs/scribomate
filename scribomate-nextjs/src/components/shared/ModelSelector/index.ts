// src/components/shared/ModelSelector/index.ts
//
// Legacy `ModelSelector` (with quality-tier tabs) and the wrapper at
// `src/components/shared/ModelSelector.tsx` were removed in the 20260509
// tier+display refactor. Use `ModelSelectorButton` / `ModelSelectorSendButton`
// (which render `ModelSelectorSimple` via portal).
export { ModelSelectorSimple, default } from './ModelSelectorSimple';
