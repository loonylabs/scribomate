'use client';

// src/components/shared/HighlightedText.tsx
// Component for rendering text with highlighted words
import React, { useMemo } from 'react';
import { escapeRegex, DIALOGUE_REGEX } from '@/lib/utils/textAnalysis';

export type HighlightColor = 'yellow' | 'red' | 'blue' | 'green' | 'orange';

export type HighlightVariant = 'default' | 'overlay';

export interface HighlightConfig {
  word: string;
  color: HighlightColor;
  caseSensitive?: boolean;
}

interface HighlightedTextProps {
  text: string;
  highlightWord?: string;
  highlightColor?: HighlightColor;
  highlights?: HighlightConfig[];
  className?: string;
  preserveWhitespace?: boolean;
  /** Phrase to highlight (substring match without word boundaries) */
  highlightPhrase?: string;
  /** Highlight all dialogue passages (text within quotation marks) */
  highlightDialogues?: boolean;
  /** Variant: 'default' (with padding/rounded) or 'overlay' (optimized for TextArea backdrop) */
  variant?: HighlightVariant;
}

/**
 * Maps highlight colors to Tailwind CSS classes
 */
const colorClasses: Record<HighlightColor, string> = {
  yellow: 'bg-yellow-200 dark:bg-yellow-800/60',
  red: 'bg-red-200 dark:bg-red-800/60',
  blue: 'bg-blue-200 dark:bg-blue-800/60',
  green: 'bg-green-200 dark:bg-green-800/60',
  orange: 'bg-orange-200 dark:bg-orange-800/60'
};

interface TextSegment {
  text: string;
  isHighlight: boolean;
  color?: HighlightColor;
}

/**
 * Splits text into segments based on highlight word(s)
 * @param text The text to split
 * @param highlightWord Single word to highlight
 * @param color Color for the highlight
 * @returns Array of text segments
 */
function splitByHighlight(
  text: string,
  highlightWord: string,
  color: HighlightColor = 'yellow'
): TextSegment[] {
  if (!highlightWord || !text) {
    return [{ text, isHighlight: false }];
  }

  const segments: TextSegment[] = [];
  // Use word boundary for accurate matching
  const regex = new RegExp(`(\\b${escapeRegex(highlightWord)}\\b)`, 'gi');
  const parts = text.split(regex);

  for (const part of parts) {
    if (!part) continue;

    // Check if this part matches the highlight word (case-insensitive)
    const isMatch = part.toLowerCase() === highlightWord.toLowerCase();

    segments.push({
      text: part,
      isHighlight: isMatch,
      color: isMatch ? color : undefined
    });
  }

  return segments;
}

/**
 * Splits text into segments based on multiple highlight configurations
 * @param text The text to split
 * @param highlights Array of highlight configurations
 * @returns Array of text segments
 */
function splitByMultipleHighlights(
  text: string,
  highlights: HighlightConfig[]
): TextSegment[] {
  if (!highlights.length || !text) {
    return [{ text, isHighlight: false }];
  }

  // Build a combined regex pattern for all words
  const patterns = highlights.map(h => `\\b${escapeRegex(h.word)}\\b`);
  const combinedRegex = new RegExp(`(${patterns.join('|')})`, 'gi');

  const parts = text.split(combinedRegex);
  const segments: TextSegment[] = [];

  for (const part of parts) {
    if (!part) continue;

    // Check if this part matches any highlight word
    const matchingHighlight = highlights.find(h =>
      h.caseSensitive
        ? part === h.word
        : part.toLowerCase() === h.word.toLowerCase()
    );

    segments.push({
      text: part,
      isHighlight: !!matchingHighlight,
      color: matchingHighlight?.color
    });
  }

  return segments;
}

/**
 * Splits text into segments based on a phrase (substring match without word boundaries)
 * Used for highlighting critique examples which are often multi-word phrases
 * @param text The text to split
 * @param phrase The phrase to highlight
 * @param color Color for the highlight
 * @returns Array of text segments
 */
function splitByPhrase(
  text: string,
  phrase: string,
  color: HighlightColor = 'orange'
): TextSegment[] {
  if (!phrase || !text) {
    return [{ text, isHighlight: false }];
  }

  const segments: TextSegment[] = [];
  // Use substring match (case-insensitive) without word boundaries
  const regex = new RegExp(`(${escapeRegex(phrase)})`, 'gi');
  const parts = text.split(regex);

  for (const part of parts) {
    if (!part) continue;

    // Check if this part matches the phrase (case-insensitive)
    const isMatch = part.toLowerCase() === phrase.toLowerCase();

    segments.push({
      text: part,
      isHighlight: isMatch,
      color: isMatch ? color : undefined
    });
  }

  return segments;
}

/**
 * Splits text into segments based on dialogue passages (text within quotation marks)
 * @param text The text to split
 * @returns Array of text segments with dialogues highlighted in blue
 */
function splitByDialogues(text: string): TextSegment[] {
  if (!text) {
    return [{ text, isHighlight: false }];
  }

  const segments: TextSegment[] = [];
  DIALOGUE_REGEX.lastIndex = 0;

  let lastIndex = 0;
  let match;
  while ((match = DIALOGUE_REGEX.exec(text)) !== null) {
    // Add non-dialogue text before this match
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index), isHighlight: false });
    }
    // Add dialogue text
    segments.push({ text: match[0], isHighlight: true, color: 'blue' });
    lastIndex = match.index + match[0].length;
  }

  // Add remaining text after last match
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), isHighlight: false });
  }

  return segments.length > 0 ? segments : [{ text, isHighlight: false }];
}

/**
 * HighlightedText Component
 *
 * Renders text with specified words highlighted. Supports single word or multiple
 * highlight configurations with different colors.
 *
 * @example
 * // Single word highlight
 * <HighlightedText text="Hello world" highlightWord="world" highlightColor="yellow" />
 *
 * @example
 * // Multiple highlights
 * <HighlightedText
 *   text="Hello world, hello there"
 *   highlights={[
 *     { word: 'hello', color: 'yellow' },
 *     { word: 'world', color: 'blue' }
 *   ]}
 * />
 */
export const HighlightedText: React.FC<HighlightedTextProps> = ({
  text,
  highlightWord,
  highlightColor = 'yellow',
  highlights,
  className = '',
  preserveWhitespace = true,
  highlightPhrase,
  highlightDialogues,
  variant = 'default',
}) => {
  // Memoize segment calculation for performance
  const segments = useMemo(() => {
    if (highlightDialogues) {
      return splitByDialogues(text);
    } else if (highlights && highlights.length > 0) {
      return splitByMultipleHighlights(text, highlights);
    } else if (highlightPhrase) {
      // Phrase highlighting (for critique examples)
      return splitByPhrase(text, highlightPhrase, highlightColor);
    } else if (highlightWord) {
      return splitByHighlight(text, highlightWord, highlightColor);
    }
    return [{ text, isHighlight: false }];
  }, [text, highlightWord, highlightColor, highlights, highlightPhrase, highlightDialogues]);

  // Determine mark styling based on variant
  const markClassName = useMemo(() => {
    if (variant === 'overlay') {
      // Overlay variant: no padding, no rounded corners
      // Optimized for TextArea backdrop to prevent layout shifts
      return 'transition-colors';
    }
    // Default variant: with padding and rounded corners for better visual appearance
    return 'rounded px-0.5 transition-colors';
  }, [variant]);

  // If no highlights, return simple text
  if (segments.length === 1 && !segments[0].isHighlight) {
    return (
      <p className={`${className} ${preserveWhitespace ? 'whitespace-pre-wrap' : ''}`}>
        {text}
      </p>
    );
  }

  return (
    <p className={`${className} ${preserveWhitespace ? 'whitespace-pre-wrap' : ''}`}>
      {segments.map((segment, index) =>
        segment.isHighlight ? (
          <mark
            key={index}
            className={`${colorClasses[segment.color || 'yellow']} ${markClassName}`}
          >
            {segment.text}
          </mark>
        ) : (
          <React.Fragment key={index}>{segment.text}</React.Fragment>
        )
      )}
    </p>
  );
};

export default HighlightedText;
