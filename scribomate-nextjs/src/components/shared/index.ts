// Shared Components Index - Phase 3

// Error Handling
export { ErrorBoundary } from './ErrorBoundary';

// Toast Components
export { default as Toast } from './Toast';
export { default as ToastContainer } from './ToastContainer';

// Dialogs
export { ConfirmDialog } from './ConfirmDialog';
export { ContentDialog } from './ContentDialog';
export type { ContentDialogMode, ContentDialogConfig } from './ContentDialog';
export { BookManagementDialog } from './BookManagementDialog';
export type { BookManagementDialogProps } from './BookManagementDialog';

// Model Selection
export { ModelSelectorButton } from './ModelSelectorButton';
export { ModelSelectorSendButton } from './ModelSelectorSendButton';

// Input Components
export { ChatInput } from './ChatInput';
export { CommandInput } from './CommandInput';
export type { CommandInputProps } from './CommandInput';

// UI Components
export { BookTypeSelector } from './BookTypeSelector';
export { BookType } from '@/shared/config/book-types.config';
export { SelectionCard } from './SelectionCard';
export type { SelectionCardProps } from './SelectionCard';
export { HeroSelectionCard } from './HeroSelectionCard';
export type { HeroSelectionCardProps, HeroSelectionCardVariant } from './HeroSelectionCard';
export { StepProgressIndicator } from './StepProgressIndicator';
export { SubPageHeader } from './SubPageHeader';
export type { SubPageHeaderProps } from './SubPageHeader';

// Tab Bar
export { TabBar } from './TabBar';
export { DEFAULT_TAB_STYLING } from './TabBar';
export type { TabConfig, TabBarProps, TabStyling } from './TabBar';

// Content Components
export { MarkdownRenderer } from './MarkdownRenderer';
export type { MarkdownVariant } from './MarkdownRenderer';

// Text Analysis & Highlighting
export { HighlightedText } from './HighlightedText';
export type { HighlightColor, HighlightConfig, HighlightVariant } from './HighlightedText';
export { HighlightedTextArea } from './HighlightedTextArea';
export { HighlightedContentEditable } from './HighlightedContentEditable';
export { SynonymPopup } from './SynonymPopup';
export { TextStatsPanel } from './TextStatsPanel';
export type { CachedSynonyms, TextStats } from './TextStatsPanel';

// Legal Components
export { TosCheckbox } from './TosCheckbox';
export { WithdrawalCheckbox } from './WithdrawalCheckbox';

// Profile & Settings
export { ProfileButton } from './ProfileButton';
export { ThemeToggle } from './settings';

// Access Control
export { AdminGuard } from './AdminGuard';
export { BetaGuard } from './BetaGuard';

// Audio Player
export { AudioPlayerControls } from './AudioPlayerControls';
export type { AudioPlayerControlsProps } from './AudioPlayerControls';
