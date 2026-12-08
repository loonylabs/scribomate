'use client';

/**
 * Voodoo Recipe — Game Component
 *
 * Class C item-combination game. Player reads a cryptic recipe and picks
 * 3 items from a candidate set. Item names resolved via
 * MiniGameContext.resolveItemName (production) or directly from a mock
 * lookup (sandbox).
 *
 * UI: cauldron-style 3-slot tray on top, candidate item grid below.
 * Click an item to add/remove from tray. Submit when 3 items selected.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/voodoo-recipe/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  recipeDescription: LocaleString;
  correctItemIds: [string, string, string];
  /** Distractor item ids from skeleton (production) or mock (sandbox). */
  distractorItemIds: string[];
  /** Resolver mapping item-id → display name. */
  resolveItemName: (itemId: string) => LocaleString | null;
  narrativeHook?: LocaleString;
  seed?: number;
  onResolve: (result: MiniGameResult) => void;
}

export function VoodooRecipeGame({
  difficulty,
  recipeDescription,
  correctItemIds,
  distractorItemIds,
  resolveItemName,
  narrativeHook,
  seed,
  onResolve,
}: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined },
      correctItemIds,
      distractorItemIds,
    });
  }, [sessionId, difficulty, correctItemIds, distractorItemIds, seed]);

  const handleToggle = useCallback((itemId: string) => {
    dispatch({ type: 'toggleItem', itemId });
  }, []);

  const handleSubmit = useCallback(() => {
    dispatch({ type: 'submit' });
  }, []);

  const handleRetry = useCallback(() => {
    setSessionId((id) => id + 1);
  }, []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen
        result={state.result}
        onAccept={onResolve}
        onRetry={handleRetry}
      />
    );
  }

  const pickLocale = (s: LocaleString): string => {
    const lang = i18n.language as 'de' | 'en';
    return s[lang] ?? s.de ?? s.en ?? '';
  };

  const itemDisplayName = (id: string): string => {
    const localized = resolveItemName(id);
    return localized ? pickLocale(localized) : id;
  };

  const hookText = narrativeHook ? pickLocale(narrativeHook) : null;
  const recipeText = pickLocale(recipeDescription);

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.voodooRecipe.title')}
        </h2>
        {hookText && (
          <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>
        )}
      </div>

      {/* Recipe scroll */}
      <div className="w-full max-w-md rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
        <div className="mb-1 text-xs font-bold uppercase text-amber-400">
          {t('adventure.minigames.voodooRecipe.recipeLabel')}
        </div>
        <div className="text-base text-text-primary italic">{recipeText}</div>
      </div>

      {/* Cauldron / selection tray */}
      <div className="w-full max-w-md">
        <div className="mb-2 text-xs font-medium text-text-secondary">
          {t('adventure.minigames.voodooRecipe.yourSelection', { count: state.selectedItemIds.length })}
        </div>
        <div className="flex gap-2">
          {[0, 1, 2].map((slot) => {
            const itemId = state.selectedItemIds[slot];
            return (
              <div
                key={slot}
                className={[
                  'flex h-16 flex-1 items-center justify-center rounded-lg border-2 border-dashed p-2 text-center text-xs',
                  itemId ? 'border-mint-500 bg-mint-500/10 text-text-primary' : 'border-border text-text-muted',
                ].join(' ')}
              >
                {itemId ? itemDisplayName(itemId) : '—'}
              </div>
            );
          })}
        </div>
      </div>

      {/* Candidate grid */}
      <div className="grid w-full max-w-md grid-cols-2 gap-2 sm:grid-cols-3">
        {state.candidateItemIds.map((id) => {
          const isSelected = state.selectedItemIds.includes(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleToggle(id)}
              disabled={state.phase !== 'choosing' || (!isSelected && state.selectedItemIds.length >= 3)}
              className={[
                'rounded-lg border p-3 text-center text-xs transition-all',
                isSelected
                  ? 'border-mint-500 bg-mint-500/20 text-text-primary'
                  : 'border-border bg-panel text-text-primary hover:border-mint-500/40 hover:bg-highlight-hover',
                'disabled:cursor-not-allowed disabled:opacity-50',
              ].join(' ')}
            >
              {itemDisplayName(id)}
            </button>
          );
        })}
      </div>

      <Button
        variant="cta"
        onClick={handleSubmit}
        disabled={state.selectedItemIds.length !== 3 || state.phase !== 'choosing'}
      >
        {t('adventure.minigames.voodooRecipe.submit')}
      </Button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
