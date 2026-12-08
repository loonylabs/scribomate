// src/components/shared/ChatInput/ChatInput.types.ts
/**
 * Shared TypeScript interfaces for ChatInput component.
 *
 * ChatInput provides a ChatGPT-like prompt input experience with:
 * - Auto-expanding textarea (starts single-line, grows with content)
 * - Smart keyboard handling (Enter submits, Shift+Enter new line)
 * - Inline send button (circular button in bottom-right corner)
 * - Loading states and disabled logic
 */

export type ChatInputVariant = 'default' | 'minimal' | 'bordered';
export type ChatInputButtonPosition = 'inside' | 'outside';

/**
 * Main props interface for ChatInput component
 */
export interface ChatInputProps {
  // ===== Core Functionality =====
  /** Current value of the input */
  value: string;

  /** Callback when text changes */
  onChangeText: (text: string) => void;

  /** Callback when user submits (Enter key or button click) */
  onSubmit: () => void;

  // ===== Behavior Configuration =====
  /** Placeholder text to show when input is empty */
  placeholder?: string;

  /** Disable input and submit button */
  disabled?: boolean;

  /** Show loading state (spinner in button) */
  loading?: boolean;

  /** Auto-focus input on mount */
  autoFocus?: boolean;

  /**
   * Require text input before enabling submit button (default: true)
   * When false: submit button enabled even with empty input
   * When true: submit button disabled until user enters text
   */
  promptRequired?: boolean;

  // ===== ChatGPT-like Features =====
  /**
   * Enable Enter key to submit (default: true)
   * When true: Enter submits, Shift+Enter adds new line
   * When false: Enter always adds new line
   */
  submitOnEnter?: boolean;

  /**
   * Allow multiline input (default: true)
   * When false: single-line input only
   */
  allowMultiline?: boolean;

  /**
   * Enable auto-expanding height (default: true)
   * When true: textarea grows/shrinks with content
   * When false: fixed height based on minHeight
   */
  autoExpand?: boolean;

  // ===== Size Constraints =====
  /** Minimum height in pixels (default: 44 for single line) */
  minHeight?: number;

  /** Maximum height in pixels (default: 200) */
  maxHeight?: number;

  /** Maximum character length */
  maxLength?: number;

  // ===== Styling Customization =====
  /** Visual variant (default: 'default') */
  variant?: ChatInputVariant;

  /**
   * Submit button position (default: 'inside')
   * 'inside': ChatGPT-style circular button in bottom-right
   * 'outside': Full-width button below input
   */
  submitButtonPosition?: ChatInputButtonPosition;

  // ===== Icons =====
  /** Icon name for submit button (default: 'send') */
  submitIcon?: 'send' | 'arrow-up' | 'check';

  // ===== Callbacks =====
  /** Callback when input gains focus */
  onFocus?: () => void;

  /** Callback when input loses focus */
  onBlur?: () => void;

  /** Callback when height changes (useful for layout adjustments) */
  onHeightChange?: (height: number) => void;

  // ===== Error Handling =====
  /** Show error state (red border) */
  error?: boolean;

  /** Error message to display */
  errorMessage?: string;

  // ===== Character Count =====
  /** Show character count indicator */
  showCharacterCount?: boolean;

  /** Position of character count ('inside' bottom-left or 'outside' below input) */
  characterCountPosition?: 'inside' | 'outside';

  /** Threshold percentage to show warning color (default: 0.9 = 90%) */
  warningThreshold?: number;

  // ===== Accessibility =====
  /** Accessible label for screen readers */
  accessibilityLabel?: string;

  /** Hint for screen readers */
  accessibilityHint?: string;

  /** ID for aria-describedby (e.g., error message) */
  ariaDescribedBy?: string;

  /** Additional class names */
  className?: string;
}

/**
 * Return type for useChatInput hook
 */
export interface UseChatInputReturn {
  /** Ref for the textarea element */
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;

  /** Function to manually adjust height */
  adjustHeight: () => void;

  /** Handler for keyboard events */
  handleKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;

  /** Handler for submit action */
  handleSubmit: () => void;

  /** Whether submit button should be disabled */
  isSubmitDisabled: boolean;
}
