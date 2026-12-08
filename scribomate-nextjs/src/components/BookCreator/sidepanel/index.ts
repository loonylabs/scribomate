/**
 * BookCreator Sidepanel Components
 *
 * Export components and config for UnifiedSidepanel integration.
 */

// Content components (for custom renderers)
export { VisualizationContent } from './VisualizationContent';
export type { VisualizationContentProps } from './VisualizationContent';

export { BookManagementContent } from './BookManagementContent';
export type { BookManagementContentProps } from './BookManagementContent';

// Config factory (for UnifiedSidepanel)
export {
  createBookCreatorSidepanelConfig,
  createBookCreatorSidepanelData,
  createBookCreatorSidepanelBehaviors,
} from './bookCreatorSidepanelConfig';
export type {
  BookCreatorVisualizationProps,
  BookCreatorBookManagementProps,
  BookCreatorSidepanelConfigProps,
  BookCreatorSidepanelData,
} from './bookCreatorSidepanelConfig';
