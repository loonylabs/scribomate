// src/components/shared/panels/index.ts
/**
 * Shared Panel Components
 * Config-driven entity panel system for BookCreator
 */

// Core panel components
export { GenericEntityPanel } from './GenericEntityPanel';
export type { GenericEntityPanelProps } from './GenericEntityPanel';

export { default as EntityPanelHeader } from './EntityPanelHeader';
export { default as EntityPanelViewMode } from './EntityPanelViewMode';
export { default as EntityPanelEditMode } from './EntityPanelEditMode';
export { default as EntityPanelControls } from './EntityPanelControls';
export { StepIndicator } from './StepIndicator';

// Field renderers
export { FieldRenderer, getValueByPath } from './FieldRenderers';
export {
  EditFieldRenderer,
  TextEditFieldRenderer,
  TextAreaEditFieldRenderer,
  TagsEditFieldRenderer,
  SelectEditFieldRenderer,
  ObjectEditFieldRenderer,
  NumberEditFieldRenderer,
} from './EditFieldRenderers';
