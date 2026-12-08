'use client';

// src/components/shared/HighlightedContentEditable.tsx
// ContentEditable div with inline text highlighting using <mark> tags
import React, { useRef, useCallback, useEffect, useMemo } from 'react';
import { HighlightColor, HighlightConfig } from './HighlightedText';
import { escapeRegex, DIALOGUE_REGEX } from '@/lib/utils/textAnalysis';

interface HighlightedContentEditableProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  highlightWord?: string;
  highlightColor?: HighlightColor;
  highlights?: HighlightConfig[];
  highlightPhrase?: string;
  /** Highlight all dialogue passages (text within quotation marks) */
  highlightDialogues?: boolean;
  className?: string;
  minHeight?: string;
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

/**
 * Extracts plain text from HTML string, converting <br> to newlines
 * and removing all other tags
 */
function extractPlainText(html: string): string {
  // DOM uses literal \n in text nodes (rendered via white-space: pre-wrap).
  // Still normalize <br> → \n and block elements for robustness against pasted/browser-injected markup.
  const normalized = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p)>/gi, '\n')
    .replace(/<(div|p)[^>]*>/gi, '');
  const temp = document.createElement('div');
  temp.innerHTML = normalized;
  return temp.textContent || temp.innerText || '';
}

/**
 * Saves current cursor position in contentEditable element
 */
function saveCursorPosition(element: HTMLDivElement): number {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return 0;

  const range = selection.getRangeAt(0);
  const preCaretRange = range.cloneRange();
  preCaretRange.selectNodeContents(element);
  preCaretRange.setEnd(range.endContainer, range.endOffset);

  return preCaretRange.toString().length;
}

/**
 * Restores cursor position in contentEditable element
 */
function restoreCursorPosition(element: HTMLDivElement, position: number): void {
  const selection = window.getSelection();
  if (!selection) return;

  let charCount = 0;
  let nodeStack: Node[] = [element];
  let node: Node | undefined;
  let foundPosition = false;
  let lastTextNode: Text | null = null;

  while (!foundPosition && (node = nodeStack.pop())) {
    if (node.nodeType === Node.TEXT_NODE) {
      const textNode = node as Text;
      lastTextNode = textNode;
      const nextCharCount = charCount + (textNode.textContent?.length || 0);

      if (position >= charCount && position <= nextCharCount) {
        const range = document.createRange();
        range.setStart(textNode, Math.min(position - charCount, textNode.textContent?.length || 0));
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        foundPosition = true;
      } else {
        charCount = nextCharCount;
      }
    } else {
      // Push child nodes in reverse order to maintain left-to-right traversal
      const children = Array.from(node.childNodes);
      for (let i = children.length - 1; i >= 0; i--) {
        nodeStack.push(children[i]);
      }
    }
  }

  // Fallback: position exceeds text content (e.g. cursor after trailing <br>).
  // Place cursor at end of element to stay on the last line.
  if (!foundPosition) {
    const range = document.createRange();
    if (lastTextNode) {
      range.setStart(lastTextNode, lastTextNode.textContent?.length || 0);
    } else {
      range.selectNodeContents(element);
      range.collapse(false);
    }
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

/**
 * Escapes HTML characters in text
 */
const escapeHTML = (str: string) =>
  str.replace(/&/g, '&amp;')
     .replace(/</g, '&lt;')
     .replace(/>/g, '&gt;')
     .replace(/"/g, '&quot;')
     .replace(/'/g, '&#039;');

/**
 * Generates HTML with dialogue passages highlighted.
 * Operates on raw text before HTML escaping to avoid regex-on-escaped-HTML issues.
 */
function generateDialogueHighlightedHTML(text: string): string {
  if (!text) return '';

  const colorClass = colorClasses.blue;
  const markOpen = `<mark class="${colorClass} rounded px-0.5 transition-colors">`;
  const markClose = '</mark>';

  // Find dialogue positions in raw text
  DIALOGUE_REGEX.lastIndex = 0;
  const segments: Array<{ start: number; end: number }> = [];
  let match;
  while ((match = DIALOGUE_REGEX.exec(text)) !== null) {
    segments.push({ start: match.index, end: match.index + match[0].length });
  }

  if (segments.length === 0) {
    return escapeHTML(text).replace(/\n/g, '<br>');
  }

  // Build HTML from segments, escaping each part individually
  let html = '';
  let lastIndex = 0;
  for (const seg of segments) {
    html += escapeHTML(text.slice(lastIndex, seg.start));
    html += markOpen + escapeHTML(text.slice(seg.start, seg.end)) + markClose;
    lastIndex = seg.end;
  }
  html += escapeHTML(text.slice(lastIndex));

  return html;
}

/**
 * Generates HTML string with highlighted text using <mark> tags
 */
function generateHighlightedHTML(
  text: string,
  highlightWord?: string,
  highlightColor: HighlightColor = 'yellow',
  highlights?: HighlightConfig[],
  highlightPhrase?: string,
  highlightDialogues?: boolean
): string {
  if (!text) return '';

  // Dialogue highlighting uses raw-text approach (before HTML escaping)
  if (highlightDialogues) {
    return generateDialogueHighlightedHTML(text);
  }

  const hasHighlighting = highlightWord || highlightPhrase || (highlights && highlights.length > 0);

  if (!hasHighlighting) {
    return escapeHTML(text);
  }

  let result = escapeHTML(text);

  // Apply highlights in priority order: highlights array > phrase > word
  if (highlights && highlights.length > 0) {
    // Multiple highlights with different colors
    highlights.forEach(h => {
      const regex = new RegExp(`\\b(${escapeRegex(h.word)})\\b`, 'gi');
      const colorClass = colorClasses[h.color];
      result = result.replace(regex, `<mark class="${colorClass} rounded px-0.5 transition-colors">$1</mark>`);
    });
  } else if (highlightPhrase) {
    // Phrase highlighting (substring match without word boundaries)
    const regex = new RegExp(`(${escapeRegex(highlightPhrase)})`, 'gi');
    const colorClass = colorClasses[highlightColor];
    result = result.replace(regex, `<mark class="${colorClass} rounded px-0.5 transition-colors">$1</mark>`);
  } else if (highlightWord) {
    // Single word highlighting
    const regex = new RegExp(`\\b(${escapeRegex(highlightWord)})\\b`, 'gi');
    const colorClass = colorClasses[highlightColor];
    result = result.replace(regex, `<mark class="${colorClass} rounded px-0.5 transition-colors">$1</mark>`);
  }

  return result;
}

/**
 * HighlightedContentEditable Component
 *
 * A contentEditable div that displays live highlighting using inline <mark> tags.
 * Unlike HighlightedTextArea (overlay approach), this component renders highlights
 * directly in the DOM, providing perfect alignment without fragile layer syncing.
 *
 * Key features:
 * - Direct DOM manipulation for highlights (no overlay)
 * - Cursor position management across content updates
 * - Plain text extraction for onChange events
 * - Supports word, phrase, and multiple highlight modes
 */
export const HighlightedContentEditable: React.FC<HighlightedContentEditableProps> = ({
  value,
  onChange,
  placeholder,
  highlightWord,
  highlightColor = 'yellow',
  highlights,
  highlightPhrase,
  highlightDialogues,
  className = '',
  minHeight = '200px',
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const isUpdatingRef = useRef(false);
  const pendingCursorRef = useRef<number | null>(null);

  // Generate highlighted HTML
  const highlightedHTML = useMemo(
    () => generateHighlightedHTML(value, highlightWord, highlightColor, highlights, highlightPhrase, highlightDialogues),
    [value, highlightWord, highlightColor, highlights, highlightPhrase, highlightDialogues]
  );

  // Handle input changes
  const handleInput = useCallback(() => {
    if (isUpdatingRef.current || !editorRef.current) return;

    // Extract plain text from contentEditable
    const plainText = extractPlainText(editorRef.current.innerHTML);

    // Only trigger onChange if text actually changed
    if (plainText !== value) {
      onChange(plainText);
    }
  }, [value, onChange]);

  // Enter: controlled insertion of "\n" into value. CSS white-space: pre-wrap
  // renders \n as a visible line break, avoiding browser <div>/<br> quirks.
  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (!editorRef.current) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const startRange = range.cloneRange();
    startRange.selectNodeContents(editorRef.current);
    startRange.setEnd(range.startContainer, range.startOffset);
    const startOffset = startRange.toString().length;

    const endRange = range.cloneRange();
    endRange.selectNodeContents(editorRef.current);
    endRange.setEnd(range.endContainer, range.endOffset);
    const endOffset = endRange.toString().length;

    const newValue = value.slice(0, startOffset) + '\n' + value.slice(endOffset);
    pendingCursorRef.current = startOffset + 1;
    onChange(newValue);
  }, [value, onChange]);

  // Handle paste - normalize to plain text to avoid HTML formatting issues
  const handlePaste = useCallback((e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');

    // Insert plain text at cursor position (with literal \n, rendered via pre-wrap)
    if (!editorRef.current) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const startRange = range.cloneRange();
    startRange.selectNodeContents(editorRef.current);
    startRange.setEnd(range.startContainer, range.startOffset);
    const startOffset = startRange.toString().length;

    const endRange = range.cloneRange();
    endRange.selectNodeContents(editorRef.current);
    endRange.setEnd(range.endContainer, range.endOffset);
    const endOffset = endRange.toString().length;

    const newValue = value.slice(0, startOffset) + text + value.slice(endOffset);
    pendingCursorRef.current = startOffset + text.length;
    onChange(newValue);
  }, [value, onChange]);

  // Update content when value or highlights change
  useEffect(() => {
    if (!editorRef.current || isUpdatingRef.current) return;

    // Skip rewrite if DOM already matches target HTML (avoids cursor jumps
    // after user input, since the browser already produced the correct DOM).
    if (editorRef.current.innerHTML === highlightedHTML && pendingCursorRef.current === null) return;

    isUpdatingRef.current = true;
    const cursorPos = pendingCursorRef.current ?? saveCursorPosition(editorRef.current);
    pendingCursorRef.current = null;
    editorRef.current.innerHTML = highlightedHTML;
    restoreCursorPosition(editorRef.current, cursorPos);
    isUpdatingRef.current = false;
  }, [value, highlightedHTML]);

  // Set initial content
  useEffect(() => {
    if (!editorRef.current) return;

    // Set initial HTML only if empty
    if (!editorRef.current.innerHTML) {
      editorRef.current.innerHTML = highlightedHTML;
    }
  }, []);

  return (
    <div
      ref={editorRef}
      contentEditable
      onInput={handleInput}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      data-placeholder={placeholder}
      className={`
        relative w-full h-full
        text-base leading-relaxed
        text-text-primary
        border-2 border-border
        rounded-lg
        focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent
        p-4
        bg-panel
        whitespace-pre-wrap
        overflow-y-auto
        empty:before:content-[attr(data-placeholder)]
        empty:before:text-text-muted
        ${className}
      `}
      style={{
        minHeight,
        wordWrap: 'break-word',
        overflowWrap: 'break-word',
      }}
      suppressContentEditableWarning
    />
  );
};

export default HighlightedContentEditable;
