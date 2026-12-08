'use client';

/**
 * useMiraStarterGrant — wraps POST /api/mira-cards/pack/grant-starter.
 *
 * Triggered by the MiraWelcomeSheet "Karten erhalten ›" button. The endpoint
 * is idempotent, so accidental double-click is safe. After successful grant,
 * the caller should refetch `useMiraState` to see the new deck.
 */

import { useCallback, useState } from 'react';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';
export interface GrantStarterResult {
  success: boolean;
  already_granted: boolean;
  card_count: number;
  card_ids?: string[];
}

export function useMiraStarterGrant() {
  const [isGranting, setIsGranting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const grant = useCallback(async (): Promise<GrantStarterResult | null> => {
    setIsGranting(true);
    setError(null);
    try {
      const res = await apiFetch('/api/mira-cards/pack/grant-starter', { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? `HTTP ${res.status}`);
        return null;
      }
      return (await res.json()) as GrantStarterResult;
    } catch (err) {
      logger.warn('[useMiraStarterGrant] grant failed', {
        context: 'useMiraStarterGrant',
        error: err instanceof Error ? err.message : String(err),
      });
      setError(String(err));
      return null;
    } finally {
      setIsGranting(false);
    }
  }, []);

  return { grant, isGranting, error };
}
