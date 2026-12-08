/**
 * Whiteboard Components
 *
 * Export all whiteboard-specific components for the conversation screen.
 */

// Sidepanel components (legacy - standalone component with own tab header)
export { WhiteboardSidepanel } from './WhiteboardSidepanel';

// Sidepanel content (for use with UnifiedSidepanel)
export { WhiteboardSidepanelContent } from './WhiteboardSidepanelContent';
export type { WhiteboardSidepanelContentProps } from './WhiteboardSidepanelContent';

// Sidepanel config factory (for UnifiedSidepanel)
export {
  createWhiteboardSidepanelConfig,
  createWhiteboardSidepanelData,
  createWhiteboardSidepanelBehaviors,
} from './whiteboardSidepanelConfig';
export type {
  WhiteboardSidepanelConfigProps,
  WhiteboardSidepanelData,
} from './whiteboardSidepanelConfig';

// Sub-components (used by sidepanel content)
export { ReadinessIndicator } from './ReadinessIndicator';
export { ReadinessScoreBar } from './ReadinessScoreBar';
export { BookTypeIndicator } from './BookTypeIndicator';
export { BookType } from '@/shared/config/book-types.config';

// Conversation components
export { SmartOptionsBar } from './SmartOptionsBar';
export { ConversationArea } from './ConversationArea';

// Dialogs
export { useWhiteboardDialogs } from './useWhiteboardDialogs';
