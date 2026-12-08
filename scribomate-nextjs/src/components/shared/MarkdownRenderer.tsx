'use client';

// src/components/shared/MarkdownRenderer.tsx
/**
 * Markdown Renderer with Tailwind CSS
 * Supports: Headings, Bold, Italic, Code, Code Blocks, Lists, Blockquotes, Links, Horizontal Rules
 *
 * Variants:
 * - 'default': Standard dark text on light background (uses semantic tokens)
 * - 'light': White/light text for dark backgrounds (e.g., user chat bubbles)
 * - 'chat': Optimized for AI chat messages with serif font and relaxed styling
 */

import React, { useMemo, memo } from 'react';
import { cn } from '@/lib/utils';

export type MarkdownVariant = 'default' | 'light' | 'chat';

interface MarkdownRendererProps {
  content: string;
  className?: string;
  /** Styling variant: 'default' for standard, 'light' for dark backgrounds, 'chat' for AI messages */
  variant?: MarkdownVariant;
}

// Variant-based style configurations
const getStyles = (variant: MarkdownVariant) => ({
  // Text colors
  textPrimary: variant === 'light' ? 'text-white' : 'text-text-primary',
  textSecondary: variant === 'light' ? 'text-white/80' : 'text-text-secondary',
  textMuted: variant === 'light' ? 'text-white/70' : 'text-text-muted',

  // Font styling
  baseFont: variant === 'chat' ? 'font-serif font-light' : '',

  // Bold styling
  bold: variant === 'light' ? 'font-semibold text-white' : 'font-semibold text-text-primary',

  // Italic styling
  italic: variant === 'light' ? 'italic text-white/90' : 'italic text-text-secondary',

  // Code styling
  inlineCode:
    variant === 'light'
      ? 'font-mono bg-white/20 px-1 py-0.5 rounded text-xs text-white'
      : 'font-mono bg-highlight px-1 py-0.5 rounded text-xs text-purple-600 dark:text-purple-400',

  // Link styling
  link:
    variant === 'light'
      ? 'text-white underline hover:text-white/80'
      : 'text-purple-600 dark:text-purple-400 underline hover:text-purple-700 dark:hover:text-purple-300',

  // Code block styling
  codeBlock:
    variant === 'light'
      ? 'font-mono bg-white/10 p-4 rounded-lg my-2 border-l-4 border-white/50 text-sm text-white overflow-x-auto'
      : 'font-mono bg-highlight p-4 rounded-lg my-2 border-l-4 border-purple-500 text-sm text-text-primary overflow-x-auto',

  // Blockquote styling
  blockquote:
    variant === 'light'
      ? 'border-l-4 border-white/50 pl-4 my-2 bg-white/10 p-4 rounded'
      : 'border-l-4 border-cyan-500 pl-4 my-2 bg-highlight p-4 rounded',

  // Paragraph base styling
  paragraph: variant === 'chat' ? 'text-sm leading-relaxed' : 'text-base leading-6',

  // Heading sizes (smaller for chat variant)
  h1: variant === 'chat' ? 'text-lg font-bold mb-2 mt-3' : 'text-2xl font-bold mb-4 mt-6',
  h2: variant === 'chat' ? 'text-base font-semibold mb-1 mt-2' : 'text-xl font-semibold mb-2 mt-4',
  h3: variant === 'chat' ? 'text-sm font-semibold mb-1 mt-2' : 'text-lg font-semibold mb-2 mt-4',
});

// Simple markdown parser for common patterns
function parseMarkdown(content: string, variant: MarkdownVariant = 'default'): React.ReactNode[] {
  const styles = getStyles(variant);
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let currentListItems: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeBlockContent = '';

  const flushListItems = () => {
    if (currentListItems.length > 0) {
      elements.push(
        <div key={`list-${elements.length}`} className="my-2">
          {currentListItems}
        </div>
      );
      currentListItems = [];
    }
  };

  const flushCodeBlock = () => {
    if (inCodeBlock && codeBlockContent) {
      elements.push(
        <div
          key={`codeblock-${elements.length}`}
          className={styles.codeBlock}
        >
          <pre className="whitespace-pre-wrap break-words">
            {codeBlockContent.trim()}
          </pre>
        </div>
      );
      codeBlockContent = '';
      inCodeBlock = false;
    }
  };

  const parseInlineMarkdown = (text: string): React.ReactNode[] => {
    const parts: React.ReactNode[] = [];
    let remaining = text;
    let key = 0;

    while (remaining.length > 0) {
      // Bold text **text**
      const boldMatch = remaining.match(/^\*\*(.*?)\*\*/);
      if (boldMatch) {
        parts.push(
          <span key={key++} className={styles.bold}>
            {boldMatch[1]}
          </span>
        );
        remaining = remaining.slice(boldMatch[0].length);
        continue;
      }

      // Italic text *text*
      const italicMatch = remaining.match(/^\*(.*?)\*/);
      if (italicMatch) {
        parts.push(
          <span key={key++} className={styles.italic}>
            {italicMatch[1]}
          </span>
        );
        remaining = remaining.slice(italicMatch[0].length);
        continue;
      }

      // Inline code `code`
      const codeMatch = remaining.match(/^`(.*?)`/);
      if (codeMatch) {
        parts.push(
          <code key={key++} className={styles.inlineCode}>
            {codeMatch[1]}
          </code>
        );
        remaining = remaining.slice(codeMatch[0].length);
        continue;
      }

      // Links [text](url)
      const linkMatch = remaining.match(/^\[([^\]]+)\]\(([^)]+)\)/);
      if (linkMatch) {
        parts.push(
          <a
            key={key++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            {linkMatch[1]}
          </a>
        );
        remaining = remaining.slice(linkMatch[0].length);
        continue;
      }

      // Regular text
      const nextSpecial = remaining.search(/[\*`\[]/);
      if (nextSpecial === -1) {
        parts.push(<span key={key++}>{remaining}</span>);
        break;
      } else {
        if (nextSpecial > 0) {
          parts.push(<span key={key++}>{remaining.slice(0, nextSpecial)}</span>);
        }
        remaining = remaining.slice(nextSpecial);
      }
    }

    return parts;
  };

  lines.forEach((line, index) => {
    // Handle code blocks
    if (line.startsWith('```')) {
      if (inCodeBlock) {
        flushCodeBlock();
      } else {
        flushListItems();
        inCodeBlock = true;
      }
      return;
    }

    if (inCodeBlock) {
      codeBlockContent += line + '\n';
      return;
    }

    // Empty lines
    if (line.trim() === '') {
      flushListItems();
      elements.push(<div key={`space-${index}`} className="h-2" />);
      return;
    }

    // Horizontal rules (---, ***, ___)
    if (line.match(/^(\-{3,}|\*{3,}|_{3,})$/)) {
      flushListItems();
      elements.push(
        <hr
          key={`hr-${index}`}
          className="my-6 border-border"
        />
      );
      return;
    }

    // Headings
    if (line.startsWith('# ')) {
      flushListItems();
      elements.push(
        <h1 key={index} className={cn(styles.h1, styles.textPrimary)}>
          {line.slice(2)}
        </h1>
      );
      return;
    }

    if (line.startsWith('## ')) {
      flushListItems();
      elements.push(
        <h2 key={index} className={cn(styles.h2, styles.textPrimary)}>
          {line.slice(3)}
        </h2>
      );
      return;
    }

    if (line.startsWith('### ')) {
      flushListItems();
      elements.push(
        <h3 key={index} className={cn(styles.h3, styles.textPrimary)}>
          {line.slice(4)}
        </h3>
      );
      return;
    }

    // List items
    if (line.startsWith('- ') || line.startsWith('* ') || /^\d+\. /.test(line)) {
      const isNumbered = /^\d+\. /.test(line);
      const content = isNumbered ? line.replace(/^\d+\. /, '') : line.slice(2);
      const bullet = '•';

      currentListItems.push(
        <div key={`list-item-${index}`} className="flex gap-2 mb-1 pl-4">
          <span className={styles.textPrimary}>{bullet}</span>
          <span className={cn('flex-1', styles.paragraph, styles.textPrimary)}>
            {parseInlineMarkdown(content)}
          </span>
        </div>
      );
      return;
    }

    // Blockquotes
    if (line.startsWith('> ')) {
      flushListItems();
      elements.push(
        <div key={index} className={styles.blockquote}>
          <p className={cn(styles.paragraph, styles.textPrimary)}>
            {parseInlineMarkdown(line.slice(2))}
          </p>
        </div>
      );
      return;
    }

    // Regular paragraphs
    flushListItems();
    elements.push(
      <p key={index} className={cn(styles.paragraph, styles.textPrimary, 'mb-2', styles.baseFont)}>
        {parseInlineMarkdown(line)}
      </p>
    );
  });

  // Flush any remaining items
  flushListItems();
  flushCodeBlock();

  return elements;
}

const MarkdownRendererComponent: React.FC<MarkdownRendererProps> = ({
  content,
  className = '',
  variant = 'default',
}) => {
  // Memoize parsed content to prevent expensive re-parsing on every render
  const parsedContent = useMemo(
    () => parseMarkdown(content, variant),
    [content, variant]
  );

  return <div className={cn(className)}>{parsedContent}</div>;
};

// Wrap with React.memo for performance optimization
export const MarkdownRenderer = memo(MarkdownRendererComponent);

export default MarkdownRenderer;
