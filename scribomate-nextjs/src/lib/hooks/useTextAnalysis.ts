'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { analyzeText, TextStats } from '@/lib/utils/textAnalysis';
import { logger } from '@/lib/logging';

export interface UseTextAnalysisOptions {
  debounceMs?: number;
  minLength?: number;
  enabled?: boolean;
}

export interface UseTextAnalysisResult {
  stats: TextStats | null;
  isAnalyzing: boolean;
  reanalyze: () => void;
}

/**
 * Hook for analyzing text with debouncing and non-blocking analysis
 *
 * @param text - The text to analyze
 * @param options - Configuration options
 * @returns Analysis results, loading state, and manual trigger function
 *
 * @example
 * ```tsx
 * const { stats, isAnalyzing, reanalyze } = useTextAnalysis(content, {
 *   debounceMs: 500,
 *   minLength: 10,
 *   enabled: true
 * });
 * ```
 */
export function useTextAnalysis(
  text: string,
  options?: UseTextAnalysisOptions
): UseTextAnalysisResult {
  const {
    debounceMs = 500,
    minLength = 0,
    enabled = true
  } = options || {};

  const [stats, setStats] = useState<TextStats | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const idleCallbackIdRef = useRef<number | null>(null);
  const lastAnalyzedTextRef = useRef<string>('');

  /**
   * Performs the text analysis using requestIdleCallback when available
   */
  const performAnalysis = useCallback((textToAnalyze: string) => {
    // Skip if disabled or text is too short
    if (!enabled || textToAnalyze.length < minLength) {
      setStats(null);
      setIsAnalyzing(false);
      return;
    }

    // Skip if text hasn't changed
    if (textToAnalyze === lastAnalyzedTextRef.current) {
      setIsAnalyzing(false);
      return;
    }

    lastAnalyzedTextRef.current = textToAnalyze;
    setIsAnalyzing(true);

    // Use requestIdleCallback for non-blocking analysis when available
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      // Cancel any pending idle callback
      if (idleCallbackIdRef.current !== null) {
        window.cancelIdleCallback(idleCallbackIdRef.current);
      }

      idleCallbackIdRef.current = window.requestIdleCallback(
        () => {
          try {
            const result = analyzeText(textToAnalyze);
            setStats(result);
          } catch (error) {
            logger.error('Text analysis error', { context: 'useTextAnalysis', error: String(error) });
            setStats(null);
          } finally {
            setIsAnalyzing(false);
            idleCallbackIdRef.current = null;
          }
        },
        { timeout: 2000 } // Fallback timeout
      );
    } else {
      // Fallback to immediate execution
      try {
        const result = analyzeText(textToAnalyze);
        setStats(result);
      } catch (error) {
        logger.error('Text analysis error', { context: 'useTextAnalysis', error: String(error) });
        setStats(null);
      } finally {
        setIsAnalyzing(false);
      }
    }
  }, [enabled, minLength]);

  /**
   * Manual trigger for reanalysis
   */
  const reanalyze = useCallback(() => {
    // Clear the last analyzed text to force reanalysis
    lastAnalyzedTextRef.current = '';
    performAnalysis(text);
  }, [text, performAnalysis]);

  /**
   * Debounced analysis effect
   */
  useEffect(() => {
    // Clear existing debounce timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Cancel pending idle callback
    if (idleCallbackIdRef.current !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
      window.cancelIdleCallback(idleCallbackIdRef.current);
      idleCallbackIdRef.current = null;
    }

    // Set new debounce timer
    debounceTimerRef.current = setTimeout(() => {
      performAnalysis(text);
    }, debounceMs);

    // Cleanup on unmount or when dependencies change
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (idleCallbackIdRef.current !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleCallbackIdRef.current);
      }
    };
  }, [text, debounceMs, performAnalysis]);

  return {
    stats,
    isAnalyzing,
    reanalyze
  };
}

export default useTextAnalysis;
