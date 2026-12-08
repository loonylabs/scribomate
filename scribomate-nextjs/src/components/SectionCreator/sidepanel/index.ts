/**
 * SectionCreator Sidepanel Components
 *
 * Export components and config for UnifiedSidepanel integration.
 */

// Content components (for custom renderers)
export { VisualizationContent } from './VisualizationContent';
export type { VisualizationContentProps } from './VisualizationContent';

// Config factory (for UnifiedSidepanel)
export {
  createSectionCreatorSidepanelConfig,
  createSectionCreatorSidepanelData,
  createSectionCreatorSidepanelBehaviors,
} from './sectionCreatorSidepanelConfig';
export type {
  SectionCreatorVisualizationProps,
  SectionCreatorExportPublishingProps,
  SectionCreatorSidepanelConfigProps,
  SectionCreatorSidepanelData,
} from './sectionCreatorSidepanelConfig';
