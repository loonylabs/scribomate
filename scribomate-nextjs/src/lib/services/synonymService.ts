// src/services/synonymService.ts
// Service for fetching synonym suggestions from the backend API
import { createClient } from '@/lib/supabase/client';
import { postViaJobPipeline } from './runLLMJob';

/**
 * Individual synonym suggestion from the API
 */
export interface SynonymSuggestion {
  /** The suggested alternative word */
  synonym: string;
  /** Description of the word's nuance (formal, informal, etc.) */
  nuance: string;
}

/**
 * QuotaInfo for credit tracking (matches backend response)
 */
export interface SynonymQuotaInfo {
  creditsUsed?: number;
  creditsRemaining?: number;
  costDollars?: number;
}

/**
 * Response from the synonym API
 */
export interface SynonymResponse {
  /** Array of synonym suggestions */
  suggestions: SynonymSuggestion[];
  /** The original word that was analyzed */
  originalWord: string;
  /** Optional context explanation from the AI */
  contextExplanation?: string;
  /** The model used for generation */
  model: string;
  /** Token usage */
  inputTokens?: number;
  outputTokens?: number;
  /** Cost in dollars */
  costDollars?: number;
  /** Quota info for credit tracking */
  quotaInfo?: SynonymQuotaInfo;
}

/**
 * Request payload for synonym suggestions
 */
export interface SynonymRequest {
  /** The text containing context for the word */
  text: string;
  /** The word to find synonyms for */
  wordToReplace: string;
  /** Optional additional context about the text style */
  context?: string;
  /** Optional model selection */
  model?: string;
  /** Optional book ID for usage tracking */
  bookId?: string;
}

// API endpoint - follows project pattern with /api prefix
const SYNONYMS_ENDPOINT = '/api/ai/text-improvement/synonym';

/**
 * Fetches synonym suggestions from the backend API
 *
 * @param text - The full text containing context for the word
 * @param word - The word to find synonyms for
 * @param options - Optional parameters
 * @returns Promise with synonym suggestions
 * @throws Error if the request fails
 *
 * @example
 * ```typescript
 * const response = await fetchSynonyms(
 *   "Das Buch war gut. Es war wirklich gut.",
 *   "gut"
 * );
 * console.log(response.suggestions);
 * // [{ synonym: "hervorragend", nuance: "formal" }, ...]
 * ```
 */
export async function fetchSynonyms(
  text: string,
  word: string,
  options?: { context?: string; model?: string; bookId?: string }
): Promise<SynonymResponse> {
  const requestBody: SynonymRequest = {
    text,
    wordToReplace: word,
    ...(options?.context && { context: options.context }),
    ...(options?.model && { model: options.model }),
    ...(options?.bookId && { bookId: options.bookId })
  };

  const r = await postViaJobPipeline<SynonymResponse>(
    `${SYNONYMS_ENDPOINT}/initiate`,
    requestBody,
    { context: 'fetchSynonyms' },
  );
  return {
    ...r.data,
    quotaInfo: {
      creditsUsed: r.quotaInfo.creditsUsed,
      costDollars: r.quotaInfo.costDollars,
    },
  };
}

/**
 * Checks if the user can make synonym requests (has valid session and credits)
 * Useful for disabling UI elements proactively
 */
export async function canUseSynonyms(): Promise<boolean> {
  try {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    return !!session?.access_token;
  } catch {
    return false;
  }
}

export default {
  fetchSynonyms,
  canUseSynonyms
};
