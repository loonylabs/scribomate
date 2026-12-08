'use client';

// src/components/shared/HighlightedTextArea.tsx
// Editable textarea with live text highlighting using overlay technique
import React, { useRef, useCallback, useEffect } from 'react';
import { HighlightedText, HighlightColor, HighlightConfig } from './HighlightedText';

interface HighlightedTextAreaProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  highlightWord?: string;
  highlightColor?: HighlightColor;
  highlights?: HighlightConfig[];
  className?: string;
  minHeight?: string;
  /** Phrase to highlight (substring match without word boundaries) */
  highlightPhrase?: string;
}

/**
 * HighlightedTextArea Component
 *
 * An editable textarea that displays live highlighting underneath the text.
 * Uses the "backdrop div" technique: a transparent textarea overlays a div
 * that renders the highlighted text with identical styling.
 *
 * Key technical requirements:
 * - Textarea and backdrop must have identical typography (font, size, line-height, padding)
 * - Textarea must be transparent to show the backdrop highlights
 * - Text color is preserved in textarea for cursor visibility
 * - Scroll positions are synchronized between both elements
 */
export const HighlightedTextArea: React.FC<HighlightedTextAreaProps> = ({
  value,
  onChange,
  placeholder,
  highlightWord,
  highlightColor = 'yellow',
  highlights,
  className = '',
  minHeight = '200px',
  highlightPhrase,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  // Sync scroll position from textarea to backdrop
  const handleScroll = useCallback(() => {
    if (textareaRef.current && backdropRef.current) {
      backdropRef.current.scrollTop = textareaRef.current.scrollTop;
      backdropRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  }, []);

  // Initial scroll sync and resize observer
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    // Sync initial scroll position
    handleScroll();

    // Add scroll listener
    textarea.addEventListener('scroll', handleScroll);
    return () => textarea.removeEventListener('scroll', handleScroll);
  }, [handleScroll]);

  // Check if highlighting is active
  const hasHighlighting = highlightWord || highlightPhrase || (highlights && highlights.length > 0);

  // Shared typography styles - must be identical for textarea and backdrop
  const sharedTypography: React.CSSProperties = {
    fontFamily: 'inherit',
    fontSize: '1rem',      // text-base
    lineHeight: '1.625',   // leading-relaxed
    padding: '1rem',       // p-4
    wordWrap: 'break-word',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
  };

  return (
    <div
      className={`relative w-full h-full ${className}`}
      style={{ minHeight }}
    >
      {/* Backdrop layer with highlighted text - white/dark bg for visible highlights */}
      <div
        ref={backdropRef}
        aria-hidden="true"
        className="absolute inset-0 overflow-hidden pointer-events-none rounded-lg border-2 border-transparent bg-panel"
        style={{
          ...sharedTypography,
          color: 'transparent', // Text invisible, only highlights visible
        }}
      >
        {hasHighlighting ? (
          <HighlightedText
            text={value || ' '} // Space prevents layout collapse when empty
            highlightWord={highlightWord}
            highlightColor={highlightColor}
            highlights={highlights}
            highlightPhrase={highlightPhrase}
            className="text-transparent" // Text itself is transparent
            preserveWhitespace={true}
            variant="overlay" // Use overlay variant to prevent layout shifts from padding
          />
        ) : (
          <span style={{ whiteSpace: 'pre-wrap' }}>{value || ' '}</span>
        )}
      </div>

      {/* Transparent textarea on top - user interacts with this */}
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="absolute inset-0 w-full h-full text-base leading-relaxed text-text-primary border-2 border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-indigo-400 focus:border-transparent resize-none bg-transparent"
        style={{
          ...sharedTypography,
          caretColor: 'auto', // Ensure cursor is visible
        }}
      />
    </div>
  );
};

export default HighlightedTextArea;
