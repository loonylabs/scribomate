// src/lib/utils/textAnalysis.ts
// Frontend text analysis utilities - ported from old frontend

export interface WordFrequency {
  word: string;
  count: number;
  percentage: number;
}

export interface StemFrequency {
  stem: string;
  exampleWord: string;
  count: number;
  percentage: number;
  words: string[];
}

export interface FillerWordResult {
  word: string;
  count: number;
}

export interface SentenceLengthResult {
  tooLong: number;      // Sentences with >40 words
  tooShort: number;     // Sentences with <5 words
  optimal: number;      // Sentences within range
  total: number;
  averageLength: number;
}

export interface DialogueStats {
  /** Number of dialogue passages found */
  count: number;
  /** Total characters in dialogue */
  dialogueChars: number;
  /** Total characters in text */
  totalChars: number;
  /** Dialogue percentage (0-100) */
  percentage: number;
}

export interface TextStats {
  wordRepetitions: WordFrequency[];
  fillerWords: FillerWordResult[];
  sentenceLength: SentenceLengthResult;
  weakVerbs: FillerWordResult[];
  dialogues: DialogueStats;
}

/**
 * German stop words to exclude from word frequency analysis
 * Note: Personal pronouns (sie, er, es, wir) are NOT filtered for narrative text analysis,
 * as their repetition can indicate style issues in storytelling.
 */
export const GERMAN_STOP_WORDS = new Set([
  'der', 'die', 'das', 'ein', 'eine', 'und', 'oder', 'aber', 'den', 'dem', 'des', 'ist', 'sind',
  'war', 'wird', 'werden', 'wurden', 'zu', 'zur', 'zum', 'in', 'im', 'an', 'am', 'auf', 'aus',
  'mit', 'bei', 'von', 'für', 'um', 'durch', 'über', 'unter', 'vor', 'nach', 'ihr', 'ihre',
  'sein', 'seine', 'hat', 'haben', 'hatte', 'hatten', 'sich', 'nicht',
  'als', 'auch', 'so', 'dann', 'noch', 'nur', 'schon', 'sehr', 'wie', 'was', 'wenn', 'weil',
  'dass', 'daß', 'da', 'wo', 'wer', 'nun', 'mir', 'dir', 'mich', 'dich', 'ihm', 'ihn',
  'einer', 'einem', 'eines', 'einen', 'dieser', 'diese', 'dieses', 'diesen', 'diesem',
  'jener', 'jene', 'jenes', 'jenen', 'jenem', 'welcher', 'welche', 'welches', 'welchen', 'welchem',
  'mein', 'meine', 'meiner', 'meines', 'meinen', 'meinem',
  'dein', 'deine', 'deiner', 'deines', 'deinen', 'deinem',
  'unser', 'unsere', 'unserer', 'unseres', 'unseren', 'unserem',
  'euer', 'eure', 'eurer', 'eures', 'euren', 'eurem',
  'können', 'kann', 'konnte', 'konnten', 'mögen', 'mag', 'mochte', 'mochten',
  'müssen', 'muss', 'musste', 'mussten', 'sollen', 'soll', 'sollte', 'sollten',
  'wollen', 'will', 'wollte', 'wollten', 'dürfen', 'darf', 'durfte', 'durften'
]);

/**
 * German filler words that often weaken prose
 */
export const GERMAN_FILLER_WORDS = [
  'eigentlich', 'irgendwie', 'quasi', 'sozusagen', 'halt', 'eben',
  'gewissermaßen', 'praktisch', 'letztendlich', 'grundsätzlich',
  'naja', 'na ja', 'tatsächlich', 'wirklich', 'ziemlich',
  'vielleicht', 'möglicherweise', 'eventuell', 'jedenfalls',
  'irgendwann', 'irgendwo', 'irgendwas', 'irgendwer'
];

/**
 * Weak verbs that often indicate passive or unengaging prose
 */
export const WEAK_VERBS = [
  'war', 'hatte', 'ging', 'kam', 'machte', 'tat', 'wurde', 'konnte',
  'wollte', 'sollte', 'musste', 'durfte', 'mochte', 'ließ',
  'gab', 'bekam', 'blieb', 'schien', 'stand', 'lag', 'saß'
];

/**
 * Regex to match dialogue passages (text within quotation marks)
 * Supports: standard ("..."), typographic (\u201C...\u201D), German (\u201E...\u201C)
 * Characters: " (U+0022), \u201C (U+201C), \u201D (U+201D), \u201E (U+201E)
 */
export const DIALOGUE_REGEX = /["\u201C\u201D\u201E]([^"\u201C\u201D\u201E]*)["\u201C\u201D\u201E]/g;

// Pre-compiled regexes for performance (avoid recompiling in loops)
const FILLER_WORD_REGEXES = GERMAN_FILLER_WORDS.map(word => ({
  word,
  regex: new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi')
}));

const WEAK_VERB_REGEXES = WEAK_VERBS.map(verb => ({
  word: verb,
  regex: new RegExp(`\\b${verb.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi')
}));

/**
 * Prepares text for analysis by cleaning and tokenizing
 * @param text The text to prepare
 * @returns Array of filtered words
 */
export function prepareText(text: string): string[] {
  if (!text) return [];

  // Clean text: remove punctuation and convert to lowercase
  const cleanedText = text
    .toLowerCase()
    .replace(/[.,\/#!?$%\^&\*;:{}=\-_`~()"""''„"«»‹›—–…]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Split into words
  const words = cleanedText.split(' ');

  // Filter: min 2 chars (to include "er" and "es"), no stop words, no numbers
  // Most 2-char words are stopwords anyway, so this is safe
  return words.filter(word =>
    word.length >= 2 &&
    !GERMAN_STOP_WORDS.has(word) &&
    !/^\d+$/.test(word)
  );
}

/**
 * Simple German stemmer that removes common endings
 * @param word The word to stem
 * @returns The word stem
 */
export function germanStemmer(word: string): string {
  if (word.length <= 3) return word;

  let stem = word.toLowerCase();

  // Step 1: Remove plural and case endings
  const endings = [
    'innen', 'ungen', 'erin', 'heit', 'keit', 'schaft', 'lich', 'isch',
    'ern', 'en', 'es', 'er', 'em', 'e', 's', 'n'
  ];

  for (const ending of endings) {
    if (stem.endsWith(ending) && stem.length - ending.length >= 3) {
      stem = stem.slice(0, -ending.length);
      break; // Only remove one ending
    }
  }

  // Step 2: Convert umlauts for better matching
  stem = stem
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss');

  return stem;
}

/**
 * Analyzes word frequency in text
 * @param text The text to analyze
 * @param topN Number of top words to return (default: 10)
 * @returns Array of word frequencies sorted by count
 */
export function analyzeWordFrequency(text: string, topN: number = 10): WordFrequency[] {
  const filteredWords = prepareText(text);
  if (filteredWords.length === 0) return [];

  const totalWords = filteredWords.length;

  // Count word frequency
  const wordFrequency: Record<string, number> = {};
  filteredWords.forEach(word => {
    wordFrequency[word] = (wordFrequency[word] || 0) + 1;
  });

  // Sort by frequency and return top N with percentage
  return Object.entries(wordFrequency)
    .map(([word, count]) => ({
      word,
      count,
      percentage: (count / totalWords) * 100
    }))
    .filter(item => item.count >= 2) // Only words that appear at least twice
    .sort((a, b) => b.count - a.count)
    .slice(0, topN);
}

/**
 * Analyzes word stem frequency for detecting repetitions across word forms
 * @param text The text to analyze
 * @param topN Number of top stems to return (default: 10)
 * @returns Array of stem frequencies sorted by count
 */
export function analyzeStemFrequency(text: string, topN: number = 10): StemFrequency[] {
  const filteredWords = prepareText(text);
  if (filteredWords.length === 0) return [];

  const totalWords = filteredWords.length;

  // Count stem frequency
  const stemFrequency: Record<string, { count: number; words: Set<string> }> = {};

  filteredWords.forEach(word => {
    const stem = germanStemmer(word);

    if (!stemFrequency[stem]) {
      stemFrequency[stem] = { count: 0, words: new Set() };
    }

    stemFrequency[stem].count += 1;
    stemFrequency[stem].words.add(word);
  });

  // Sort by frequency and return top N
  return Object.entries(stemFrequency)
    .map(([stem, { count, words }]) => ({
      stem,
      exampleWord: Array.from(words)[0],
      count,
      percentage: (count / totalWords) * 100,
      words: Array.from(words).sort()
    }))
    .filter(item => item.count >= 2) // Only stems that appear at least twice
    .sort((a, b) => b.count - a.count)
    .slice(0, topN);
}

/**
 * Analyzes filler word usage in text
 * @param text The text to analyze
 * @returns Array of filler words found with their counts
 */
export function analyzeFillerWords(text: string): FillerWordResult[] {
  if (!text) return [];

  const results: FillerWordResult[] = [];

  // Use pre-compiled regexes for performance
  for (const { word, regex } of FILLER_WORD_REGEXES) {
    // Reset regex lastIndex for global matching
    regex.lastIndex = 0;
    const matches = text.match(regex);

    if (matches && matches.length > 0) {
      results.push({
        word,
        count: matches.length
      });
    }
  }

  // Sort alphabetically
  return results.sort((a, b) => a.word.localeCompare(b.word, 'de'));
}

/**
 * Analyzes weak verb usage in text
 * @param text The text to analyze
 * @returns Array of weak verbs found with their counts
 */
export function analyzeWeakVerbs(text: string): FillerWordResult[] {
  if (!text) return [];

  const results: FillerWordResult[] = [];

  // Use pre-compiled regexes for performance
  for (const { word, regex } of WEAK_VERB_REGEXES) {
    // Reset regex lastIndex for global matching
    regex.lastIndex = 0;
    const matches = text.match(regex);

    if (matches && matches.length > 0) {
      results.push({
        word,
        count: matches.length
      });
    }
  }

  // Sort by count descending
  return results.sort((a, b) => b.count - a.count);
}

/**
 * Analyzes sentence length distribution
 * @param text The text to analyze
 * @returns Sentence length statistics
 */
export function analyzeSentenceLength(text: string): SentenceLengthResult {
  if (!text || text.trim().length === 0) {
    return { tooLong: 0, tooShort: 0, optimal: 0, total: 0, averageLength: 0 };
  }

  // Split by sentence-ending punctuation
  const sentences = text
    .split(/[.!?]+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);

  if (sentences.length === 0) {
    return { tooLong: 0, tooShort: 0, optimal: 0, total: 0, averageLength: 0 };
  }

  let tooLong = 0;
  let tooShort = 0;
  let optimal = 0;
  let totalWords = 0;

  const TOO_LONG_THRESHOLD = 40;
  const TOO_SHORT_THRESHOLD = 5;

  for (const sentence of sentences) {
    const wordCount = sentence.split(/\s+/).filter(w => w.length > 0).length;
    totalWords += wordCount;

    if (wordCount > TOO_LONG_THRESHOLD) {
      tooLong++;
    } else if (wordCount < TOO_SHORT_THRESHOLD) {
      tooShort++;
    } else {
      optimal++;
    }
  }

  return {
    tooLong,
    tooShort,
    optimal,
    total: sentences.length,
    averageLength: Math.round(totalWords / sentences.length)
  };
}

/**
 * Analyzes dialogue passages in text (text within quotation marks)
 * @param text The text to analyze
 * @returns Dialogue statistics
 */
export function analyzeDialogues(text: string): DialogueStats {
  if (!text || text.trim().length === 0) {
    return { count: 0, dialogueChars: 0, totalChars: 0, percentage: 0 };
  }

  const totalChars = text.length;
  let count = 0;
  let dialogueChars = 0;

  // Reset regex lastIndex for global matching
  DIALOGUE_REGEX.lastIndex = 0;
  let match;
  while ((match = DIALOGUE_REGEX.exec(text)) !== null) {
    count++;
    // Count the full match including quotes
    dialogueChars += match[0].length;
  }

  const percentage = totalChars > 0 ? Math.round((dialogueChars / totalChars) * 100) : 0;

  return { count, dialogueChars, totalChars, percentage };
}

/**
 * Performs full text analysis combining all metrics
 * @param text The text to analyze
 * @returns Complete text statistics
 */
export function analyzeText(text: string): TextStats {
  return {
    wordRepetitions: analyzeWordFrequency(text, 10),
    fillerWords: analyzeFillerWords(text),
    sentenceLength: analyzeSentenceLength(text),
    weakVerbs: analyzeWeakVerbs(text),
    dialogues: analyzeDialogues(text)
  };
}

/**
 * Escapes special regex characters in a string
 * @param string The string to escape
 * @returns Escaped string safe for use in RegExp
 */
export function escapeRegex(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Counts total words in text
 * Splits by whitespace and filters out empty strings
 * @param text The text to count words in
 * @returns Total number of words
 */
export function countWords(text: string | undefined | null): number {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(word => word.length > 0).length;
}

/**
 * Counts occurrences of a word in text (case-insensitive)
 * @param text The text to search
 * @param word The word to count
 * @returns Number of occurrences
 */
export function countWordOccurrences(text: string, word: string): number {
  if (!text || !word) return 0;
  const regex = new RegExp(`\\b${escapeRegex(word)}\\b`, 'gi');
  const matches = text.match(regex);
  return matches ? matches.length : 0;
}

/**
 * Finds all positions of a word in text for highlighting
 * @param text The text to search
 * @param word The word to find
 * @returns Array of { start, end } positions
 */
export function findWordPositions(text: string, word: string): Array<{ start: number; end: number }> {
  if (!text || !word) return [];

  const positions: Array<{ start: number; end: number }> = [];
  const regex = new RegExp(`\\b${escapeRegex(word)}\\b`, 'gi');

  let match;
  while ((match = regex.exec(text)) !== null) {
    positions.push({
      start: match.index,
      end: match.index + match[0].length
    });
  }

  return positions;
}
