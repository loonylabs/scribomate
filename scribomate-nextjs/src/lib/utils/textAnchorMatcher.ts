/**
 * Text Anchor Matcher
 *
 * Utility for matching moment anchor contexts to positions in section text.
 * Used for precise image placement in PDF export.
 *
 * Matching Strategy:
 * 1. Keyword scoring (primary): Score sentences by keyword occurrences
 * 2. Fuzzy matching (fallback): Levenshtein distance on approximateSentence
 * 3. Position 0 (ultimate fallback): First position if no match found
 */

import type { AnchorPoint } from '@/shared/types/tti.moment.types';

// ============================================
// TYPES
// ============================================

/**
 * Result of anchor position matching
 */
export interface AnchorMatchResult {
  /** Character position in the section content where the anchor was found */
  position: number;
  /** The matched sentence text */
  matchedSentence: string;
  /** Confidence score (0-1) - higher is better */
  confidence: number;
  /** Which strategy found the match */
  strategy: 'keyword' | 'fuzzy' | 'fallback';
}

/**
 * Internal representation of a sentence with its position
 */
interface SentenceWithPosition {
  text: string;
  startPosition: number;
  endPosition: number;
}

// ============================================
// CONSTANTS
// ============================================

/** Minimum keyword length to consider for matching */
const MIN_KEYWORD_LENGTH = 3;

/** Maximum keywords to use for matching */
const MAX_KEYWORDS = 5;

/** Minimum confidence threshold for keyword matching */
const KEYWORD_CONFIDENCE_THRESHOLD = 0.3;

/** Minimum confidence threshold for fuzzy matching */
const FUZZY_CONFIDENCE_THRESHOLD = 0.5;

// ============================================
// HELPER FUNCTIONS
// ============================================

/**
 * Split text into sentences with their positions.
 * Handles German and English sentence structures.
 */
export function splitIntoSentences(text: string): SentenceWithPosition[] {
  if (!text || text.trim().length === 0) {
    return [];
  }

  const sentences: SentenceWithPosition[] = [];

  // Match sentence endings: . ! ? followed by space or end of string
  // Also handles quotes and parentheses after punctuation
  const sentenceRegex = /[^.!?]*[.!?]+["'\u201C\u201D\u2018\u2019)]*\s*/g;

  let match;
  while ((match = sentenceRegex.exec(text)) !== null) {
    const sentenceText = match[0].trim();
    if (sentenceText.length > 0) {
      sentences.push({
        text: sentenceText,
        startPosition: match.index,
        endPosition: match.index + match[0].length,
      });
    }
  }

  // Handle text without sentence-ending punctuation (e.g., last fragment)
  const lastSentence = sentences[sentences.length - 1];
  const lastEndPos = lastSentence ? lastSentence.endPosition : 0;
  const remaining = text.slice(lastEndPos).trim();

  if (remaining.length > 0) {
    sentences.push({
      text: remaining,
      startPosition: lastEndPos,
      endPosition: text.length,
    });
  }

  return sentences;
}

/**
 * Calculate Levenshtein distance between two strings.
 * Used for fuzzy matching of approximate sentences.
 */
export function levenshteinDistance(a: string, b: string): number {
  const aLower = a.toLowerCase();
  const bLower = b.toLowerCase();

  if (aLower.length === 0) return bLower.length;
  if (bLower.length === 0) return aLower.length;

  const matrix: number[][] = [];

  // Initialize matrix
  for (let i = 0; i <= bLower.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= aLower.length; j++) {
    matrix[0][j] = j;
  }

  // Fill matrix
  for (let i = 1; i <= bLower.length; i++) {
    for (let j = 1; j <= aLower.length; j++) {
      if (bLower.charAt(i - 1) === aLower.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1, // insertion
          matrix[i - 1][j] + 1 // deletion
        );
      }
    }
  }

  return matrix[bLower.length][aLower.length];
}

/**
 * Calculate similarity score (0-1) based on Levenshtein distance.
 */
export function calculateSimilarity(a: string, b: string): number {
  const distance = levenshteinDistance(a, b);
  const maxLength = Math.max(a.length, b.length);
  if (maxLength === 0) return 1;
  return 1 - distance / maxLength;
}

/**
 * Normalize a keyword for comparison.
 */
function normalizeKeyword(keyword: string): string {
  return keyword.toLowerCase().trim();
}

/**
 * Filter and normalize keywords for matching.
 */
function prepareKeywords(keywords: string[]): string[] {
  return keywords
    .map(normalizeKeyword)
    .filter((k) => k.length >= MIN_KEYWORD_LENGTH)
    .slice(0, MAX_KEYWORDS);
}

/**
 * Count keyword matches in a sentence.
 * Returns a score based on the number of unique keywords found.
 */
function scoreKeywordMatches(sentence: string, keywords: string[]): number {
  if (keywords.length === 0) return 0;

  const sentenceLower = sentence.toLowerCase();
  let matchCount = 0;

  for (const keyword of keywords) {
    if (sentenceLower.includes(keyword)) {
      matchCount++;
    }
  }

  return matchCount / keywords.length;
}

// ============================================
// MAIN FUNCTIONS
// ============================================

/**
 * Find the anchor position for a moment in section content.
 *
 * @param sectionContent - The full text content of the section
 * @param anchorPoint - The anchor point (keywords + approximateSentence) to match
 * @returns AnchorMatchResult with position and confidence, or null if content is empty
 */
export function findAnchorPosition(
  sectionContent: string,
  anchorPoint: AnchorPoint
): AnchorMatchResult | null {
  // Handle empty content
  if (!sectionContent || sectionContent.trim().length === 0) {
    return null;
  }

  const sentences = splitIntoSentences(sectionContent);

  // If no sentences found, return position 0
  if (sentences.length === 0) {
    return {
      position: 0,
      matchedSentence: sectionContent.trim().substring(0, 100),
      confidence: 0,
      strategy: 'fallback',
    };
  }

  // Strategy 1: Keyword matching
  const keywords = prepareKeywords(anchorPoint.keywords);

  if (keywords.length > 0) {
    let bestMatch: SentenceWithPosition | null = null;
    let bestScore = 0;

    for (const sentence of sentences) {
      const score = scoreKeywordMatches(sentence.text, keywords);
      if (score > bestScore) {
        bestScore = score;
        bestMatch = sentence;
      }
    }

    if (bestMatch && bestScore >= KEYWORD_CONFIDENCE_THRESHOLD) {
      return {
        position: bestMatch.endPosition,
        matchedSentence: bestMatch.text,
        confidence: bestScore,
        strategy: 'keyword',
      };
    }
  }

  // Strategy 2: Fuzzy matching on approximateSentence
  if (
    anchorPoint.approximateSentence &&
    anchorPoint.approximateSentence.length >= 10
  ) {
    let bestMatch: SentenceWithPosition | null = null;
    let bestSimilarity = 0;

    for (const sentence of sentences) {
      const similarity = calculateSimilarity(
        sentence.text,
        anchorPoint.approximateSentence
      );
      if (similarity > bestSimilarity) {
        bestSimilarity = similarity;
        bestMatch = sentence;
      }
    }

    if (bestMatch && bestSimilarity >= FUZZY_CONFIDENCE_THRESHOLD) {
      return {
        position: bestMatch.endPosition,
        matchedSentence: bestMatch.text,
        confidence: bestSimilarity,
        strategy: 'fuzzy',
      };
    }
  }

  // Strategy 3: Fallback to first sentence
  const firstSentence = sentences[0];
  return {
    position: firstSentence.endPosition,
    matchedSentence: firstSentence.text,
    confidence: 0,
    strategy: 'fallback',
  };
}

/**
 * Find anchor positions for multiple moments.
 * Uses the END anchor point for positioning (image placed after moment ends).
 * Moments are returned in order of their position in the text.
 *
 * @param sectionContent - The full text content of the section
 * @param moments - Array of moments with their anchor contexts (containing start/end)
 * @returns Array of results with moment ID and position, sorted by position
 */
export function findAllAnchorPositions(
  sectionContent: string,
  moments: Array<{ id: string; anchorContext?: { start: AnchorPoint; end: AnchorPoint } }>
): Array<{ id: string; result: AnchorMatchResult | null }> {
  const results = moments.map((moment) => {
    if (!moment.anchorContext?.end) {
      // No anchor context or no end anchor - use fallback position 0
      return {
        id: moment.id,
        result: sectionContent
          ? {
              position: 0,
              matchedSentence: sectionContent.trim().substring(0, 100),
              confidence: 0,
              strategy: 'fallback' as const,
            }
          : null,
      };
    }

    // Use the END anchor for image placement (after the moment concludes)
    return {
      id: moment.id,
      result: findAnchorPosition(sectionContent, moment.anchorContext.end),
    };
  });

  // Sort by position (nulls at end, then by position ascending)
  return results.sort((a, b) => {
    if (a.result === null) return 1;
    if (b.result === null) return -1;
    return a.result.position - b.result.position;
  });
}
