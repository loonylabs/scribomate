/**
 * Text Chunker Service
 *
 * Splits long text into chunks suitable for TTS processing.
 * Respects sentence boundaries to ensure natural speech output.
 *
 * @since TTS Chunking Feature v1.0
 * @updated Audio/Export Refactoring v1.0 - Uses centralized config
 */

import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { TTS_NARRATION_WPM } from '@/lib/config/whiteboard-story/word-count.config';

/**
 * Configuration for text chunking
 */
export interface TextChunkerConfig {
  /** Minimum chunk size in characters */
  minChunkSize: number;
  /** Maximum chunk size in characters */
  maxChunkSize: number;
  /** Absolute maximum - TTS provider limit */
  hardLimit: number;
}

/**
 * Result of text chunking
 */
export interface ChunkResult {
  /** Array of text chunks */
  chunks: string[];
  /** Total character count */
  totalCharacters: number;
  /** Number of chunks created */
  chunkCount: number;
}

/**
 * Default configuration from centralized exports config
 */
const DEFAULT_CONFIG: TextChunkerConfig = {
  minChunkSize: EXPORT_CONFIG.tts.minChunkSize,
  maxChunkSize: EXPORT_CONFIG.tts.maxChunkSize,
  hardLimit: EXPORT_CONFIG.tts.hardLimit,
};

/**
 * Sentence-ending patterns (ordered by priority)
 */
const SENTENCE_ENDINGS = [
  /[.!?]["'\u201C\u201D\u2018\u2019)}\]]*\s+/g,  // Period, exclamation, question with optional quotes
  /[.!?]\s*/g,                                    // Simple sentence endings
];

/**
 * Secondary break points (for very long sentences)
 */
const SECONDARY_BREAKS = [
  /[;:]\s+/g,         // Semicolon, colon
  /,\s+/g,            // Comma
  /\s+[-–—]\s+/g,     // Dashes with spaces
  /\s+/g,             // Any whitespace (last resort)
];

/**
 * Text Chunker Service Class
 */
export class TextChunkerService {
  private config: TextChunkerConfig;

  constructor(config?: Partial<TextChunkerConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Split text into chunks optimized for TTS processing
   *
   * Strategy:
   * 1. If text is short enough, return as single chunk
   * 2. Otherwise, split at sentence boundaries
   * 3. Accumulate sentences until reaching target size (3000-3900)
   * 4. For very long sentences, fall back to secondary break points
   *
   * @param text - The text to split
   * @returns ChunkResult with array of chunks and metadata
   */
  splitIntoChunks(text: string): ChunkResult {
    const normalizedText = this.normalizeText(text);

    // Short text - no splitting needed
    if (normalizedText.length <= this.config.maxChunkSize) {
      return {
        chunks: [normalizedText],
        totalCharacters: normalizedText.length,
        chunkCount: 1,
      };
    }

    // Split into sentences first
    const sentences = this.splitIntoSentences(normalizedText);
    const chunks = this.assembleSentencesIntoChunks(sentences);

    return {
      chunks,
      totalCharacters: normalizedText.length,
      chunkCount: chunks.length,
    };
  }

  /**
   * Normalize text for consistent processing
   */
  private normalizeText(text: string): string {
    return text
      .replace(/\r\n/g, '\n')           // Normalize line endings
      .replace(/\n{3,}/g, '\n\n')       // Max 2 consecutive newlines
      .replace(/[ \t]+/g, ' ')          // Collapse multiple spaces/tabs
      .trim();
  }

  /**
   * Split text into sentences using sentence-ending patterns
   */
  private splitIntoSentences(text: string): string[] {
    const sentences: string[] = [];
    let remaining = text;

    // Try primary sentence endings first
    for (const pattern of SENTENCE_ENDINGS) {
      if (remaining.length === 0) break;

      const parts = remaining.split(pattern);
      if (parts.length > 1) {
        // Reconstruct sentences with their endings
        const matches = remaining.match(pattern) || [];
        for (let i = 0; i < parts.length; i++) {
          if (parts[i].trim()) {
            const sentence = parts[i].trim() + (matches[i] || '');
            sentences.push(sentence.trim());
          }
        }
        remaining = '';
        break;
      }
    }

    // If no sentence endings found, treat entire text as one sentence
    if (sentences.length === 0 && remaining.length > 0) {
      sentences.push(remaining.trim());
    }

    return sentences.filter(s => s.length > 0);
  }

  /**
   * Split normalized text into paragraphs on blank lines.
   */
  private splitIntoParagraphs(text: string): string[] {
    return text.split(/\n\n+/).map(p => p.trim()).filter(p => p.length > 0);
  }

  /**
   * Assemble sentences into optimally-sized chunks
   */
  private assembleSentencesIntoChunks(sentences: string[]): string[] {
    const chunks: string[] = [];
    let currentChunk = '';

    for (const sentence of sentences) {
      // Check if sentence itself is too long
      if (sentence.length > this.config.maxChunkSize) {
        // Save current chunk if not empty
        if (currentChunk.trim()) {
          chunks.push(currentChunk.trim());
          currentChunk = '';
        }
        // Split long sentence into smaller parts
        const subChunks = this.splitLongSentence(sentence);
        chunks.push(...subChunks);
        continue;
      }

      // Try adding sentence to current chunk
      const potentialChunk = currentChunk
        ? currentChunk + ' ' + sentence
        : sentence;

      if (potentialChunk.length <= this.config.maxChunkSize) {
        // Fits - add to current chunk
        currentChunk = potentialChunk;
      } else {
        // Doesn't fit - save current and start new
        if (currentChunk.trim()) {
          chunks.push(currentChunk.trim());
        }
        currentChunk = sentence;
      }
    }

    // Don't forget the last chunk
    if (currentChunk.trim()) {
      chunks.push(currentChunk.trim());
    }

    return chunks;
  }

  /**
   * Count words in normalized text
   */
  private countWords(text: string): number {
    return text.trim().split(/\s+/).filter(w => w.length > 0).length;
  }

  /**
   * Assemble sentences into N evenly-distributed chunks using adaptive targeting.
   *
   * After each chunk commit, the target for the next chunk is recalculated as
   * ceil(remainingWords / remainingChunks). This absorbs sentence-boundary drift
   * into subsequent chunks instead of accumulating a small tail chunk.
   */
  private assembleSentencesIntoWordChunks(sentences: string[], totalWords: number, targetChunks: number): string[] {
    const chunks: string[] = [];
    const wordCounts = sentences.map(s => this.countWords(s));

    let remainingWords = totalWords;
    let remainingChunks = targetChunks;
    let currentChunk = '';
    let currentWordCount = 0;

    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];
      const sentenceWords = wordCounts[i];

      if (sentence.length > this.config.hardLimit) {
        if (currentChunk.trim()) {
          chunks.push(currentChunk.trim());
          remainingWords -= currentWordCount;
          remainingChunks = Math.max(1, remainingChunks - 1);
          currentChunk = '';
          currentWordCount = 0;
        }
        chunks.push(...this.splitLongSentence(sentence));
        remainingWords -= sentenceWords;
        continue;
      }

      const adaptiveTarget = Math.ceil(remainingWords / remainingChunks);
      const potentialCount = currentWordCount + sentenceWords;

      if (currentChunk === '' || potentialCount <= adaptiveTarget) {
        currentChunk = currentChunk ? currentChunk + ' ' + sentence : sentence;
        currentWordCount = potentialCount;
      } else {
        chunks.push(currentChunk.trim());
        remainingWords -= currentWordCount;
        remainingChunks = Math.max(1, remainingChunks - 1);
        currentChunk = sentence;
        currentWordCount = sentenceWords;
      }
    }

    if (currentChunk.trim()) chunks.push(currentChunk.trim());

    return chunks;
  }

  /**
   * Group whole paragraphs into N chunks using adaptive closest-to-target assignment.
   * Paragraphs are never split; oversized ones (> hardLimit) fall back to sentence splitting.
   */
  private assembleParagraphsIntoChunks(
    paragraphs: string[],
    totalWords: number,
    targetChunks: number
  ): string[] {
    const chunks: string[] = [];
    const wordCounts = paragraphs.map(p => this.countWords(p));

    let remainingWords = totalWords;
    let remainingChunks = targetChunks;
    let currentParts: string[] = [];
    let currentWordCount = 0;

    const commitCurrent = () => {
      if (currentParts.length === 0) return;
      chunks.push(currentParts.join('\n\n'));
      remainingWords -= currentWordCount;
      remainingChunks = Math.max(1, remainingChunks - 1);
      currentParts = [];
      currentWordCount = 0;
    };

    for (let i = 0; i < paragraphs.length; i++) {
      const paragraph = paragraphs[i];
      const paragraphWords = wordCounts[i];

      if (paragraph.length > this.config.hardLimit) {
        commitCurrent();
        const sentences = this.splitIntoSentences(paragraph);
        const subChunks = this.assembleSentencesIntoChunks(sentences);
        chunks.push(...subChunks);
        remainingWords -= paragraphWords;
        remainingChunks = Math.max(1, remainingChunks - subChunks.length);
        continue;
      }

      const adaptiveTarget = Math.ceil(remainingWords / remainingChunks);
      const potential = currentWordCount + paragraphWords;

      if (currentParts.length === 0) {
        currentParts.push(paragraph);
        currentWordCount = paragraphWords;
      } else if (potential <= adaptiveTarget) {
        currentParts.push(paragraph);
        currentWordCount = potential;
      } else {
        const distCurrent = Math.abs(currentWordCount - adaptiveTarget);
        const distPotential = Math.abs(potential - adaptiveTarget);

        if (distPotential < distCurrent) {
          currentParts.push(paragraph);
          currentWordCount = potential;
          commitCurrent();
        } else {
          commitCurrent();
          currentParts.push(paragraph);
          currentWordCount = paragraphWords;
        }
      }
    }

    if (currentParts.length > 0) {
      chunks.push(currentParts.join('\n\n'));
    }

    return chunks;
  }

  /**
   * Split a very long sentence using secondary break points
   */
  private splitLongSentence(sentence: string): string[] {
    const chunks: string[] = [];
    let remaining = sentence;

    while (remaining.length > this.config.maxChunkSize) {
      let splitIndex = -1;

      // Try each secondary break pattern
      for (const pattern of SECONDARY_BREAKS) {
        const matches = [...remaining.matchAll(pattern)];

        // Find the best split point (closest to maxChunkSize without exceeding)
        for (const match of matches) {
          const index = match.index! + match[0].length;
          if (index <= this.config.maxChunkSize && index > splitIndex) {
            splitIndex = index;
          }
        }

        if (splitIndex > 0) break;
      }

      // If no good split point found, force split at maxChunkSize
      if (splitIndex <= 0) {
        splitIndex = this.config.maxChunkSize;
      }

      chunks.push(remaining.slice(0, splitIndex).trim());
      remaining = remaining.slice(splitIndex).trim();
    }

    // Add remaining text
    if (remaining.length > 0) {
      chunks.push(remaining);
    }

    return chunks;
  }

  /**
   * Validate that all chunks are within limits
   */
  validateChunks(chunks: string[]): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i].length > this.config.hardLimit) {
        errors.push(
          `Chunk ${i + 1} exceeds hard limit: ${chunks[i].length} > ${this.config.hardLimit}`
        );
      }
      if (chunks[i].length === 0) {
        errors.push(`Chunk ${i + 1} is empty`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * Split text into duration-based chunks for quality-optimized TTS.
   *
   * Paragraph-first: whole paragraphs (\n\n-separated) are grouped into N chunks
   * using adaptive closest-to-target assignment — paragraphs are never split.
   * Oversized paragraphs (> hardLimit chars) fall back to sentence splitting.
   * Texts without paragraph structure use sentence-based adaptive splitting.
   *
   * N = ceil(estimatedSeconds / targetMaxChunkSeconds)
   */
  splitIntoDurationChunks(text: string): ChunkResult {
    const normalized = this.normalizeText(text);
    const wordCount = this.countWords(normalized);
    const estimatedSeconds = (wordCount / TTS_NARRATION_WPM) * 60;
    const targetMaxSeconds = EXPORT_CONFIG.tts.targetMaxChunkSeconds;

    const N = Math.ceil(estimatedSeconds / targetMaxSeconds);

    if (N <= 1) {
      return { chunks: [normalized], totalCharacters: normalized.length, chunkCount: 1 };
    }

    const paragraphs = this.splitIntoParagraphs(normalized);

    if (paragraphs.length > 1) {
      const chunks = this.assembleParagraphsIntoChunks(paragraphs, wordCount, N);
      return { chunks, totalCharacters: normalized.length, chunkCount: chunks.length };
    }

    // No paragraph structure: sentence-based adaptive splitting
    const sentences = this.splitIntoSentences(normalized);
    const chunks = this.assembleSentencesIntoWordChunks(sentences, wordCount, N);
    return { chunks, totalCharacters: normalized.length, chunkCount: chunks.length };
  }

  /**
   * Get estimated TTS request count for a text
   */
  estimateChunkCount(text: string): number {
    const normalizedLength = this.normalizeText(text).length;
    if (normalizedLength <= this.config.maxChunkSize) {
      return 1;
    }
    return Math.ceil(normalizedLength / this.config.minChunkSize);
  }
}

// Export singleton instance with default config
export const textChunkerService = new TextChunkerService();
