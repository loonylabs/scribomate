'use client';

/**
 * useBookCharacters — client-side hook returning the canonical character list
 * for a book (entity > whiteboard > illustration priority, from the server
 * loader `loadBookCharacterDetails`).
 *
 * This is the single entry point for UI components that need to display
 * characters after R37. Previously, components read
 * `book_data.book.whiteboardStoryConfig.concept.{mainCharacter,supportingCharacters}`
 * directly; during the R37 transition we dual-write both the concept fields
 * AND canonical entities, and this hook reads the merged view so consumers
 * are already on the canonical path.
 *
 * @since character-data consolidation (entity-backed characters)
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';

interface CharactersResponse {
  success: boolean;
  data: { characters: CharacterDetail[] };
}

export interface UseBookCharactersResult {
  characters: CharacterDetail[] | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export function useBookCharacters(
  bookId: string | null | undefined,
  options: { includeProvenance?: boolean } = {},
): UseBookCharactersResult {
  const [characters, setCharacters] = useState<CharacterDetail[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Guard against state updates after unmount.
  const mountedRef = useRef(true);
  const { includeProvenance = false } = options;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!bookId) {
      setCharacters(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const url = includeProvenance
        ? `/api/books/${bookId}/characters?provenance=1`
        : `/api/books/${bookId}/characters`;
      const response = await apiClient.get<CharactersResponse>(url);
      if (!mountedRef.current) return;
      if (!response.success) {
        throw new Error('Characters response not marked as success');
      }
      setCharacters(response.data?.characters ?? []);
    } catch (err) {
      if (!mountedRef.current) return;
      const message = err instanceof Error ? err.message : 'Unknown error';
      logger.warn('[useBookCharacters] Failed to load', {
        context: 'useBookCharacters',
        metadata: { bookId, error: message },
      });
      setError(message);
      setCharacters(null);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [bookId, includeProvenance]);

  useEffect(() => {
    void load();
  }, [load]);

  return { characters, loading, error, refetch: load };
}
