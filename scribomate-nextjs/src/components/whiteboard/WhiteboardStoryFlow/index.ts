/**
 * WhiteboardStoryFlow
 *
 * Components:
 * - ConceptDetailDialog: Shows full story concept details (used in complete state)
 *
 * Hooks:
 * - useWhiteboardStoryFlow: Loads story state from book_data on mount,
 *   detects completion after pipeline runs (full / story-only modes)
 */

export { ConceptDetailDialog } from './ConceptDetailDialog';
export { useWhiteboardStoryFlow } from './hooks/useWhiteboardStoryFlow';
export type { UseWhiteboardStoryFlowReturn } from './hooks/useWhiteboardStoryFlow';
