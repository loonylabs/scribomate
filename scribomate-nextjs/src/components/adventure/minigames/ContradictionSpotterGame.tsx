'use client';

/**
 * Contradiction Spotter — Game Component
 *
 * NPC claim + 3-4 fact options as cards. Player taps the contradicting one.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/contradiction-spotter/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  npcClaim: LocaleString;
  factOptions: Array<{ id: string; text: LocaleString }>;
  contradictingFactId: string;
  narrativeHook?: LocaleString;
  onResolve: (result: MiniGameResult) => void;
}

export function ContradictionSpotterGame({ difficulty, npcClaim, factOptions, contradictingFactId, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty, npcClaim, factOptions, contradictingFactId } });
  }, [sessionId, difficulty, npcClaim, factOptions, contradictingFactId]);

  const handlePick = useCallback((id: string) => dispatch({ type: 'pick', id }), []);
  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />;
  }

  const pickLocale = (s: LocaleString): string => {
    const lang = i18n.language as 'de' | 'en';
    return s[lang] ?? s.de ?? s.en ?? '';
  };
  const hookText = narrativeHook ? pickLocale(narrativeHook) : null;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.contradictionSpotter.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.contradictionSpotter.instruction')}
        </p>
      </div>

      <div className="w-full max-w-md rounded-lg border border-red-500/30 bg-red-500/10 p-3">
        <div className="text-xs uppercase text-red-300">
          {t('adventure.minigames.contradictionSpotter.claimLabel')}
        </div>
        <div className="mt-1 text-sm font-medium text-text-primary">"{pickLocale(npcClaim)}"</div>
      </div>

      <div className="w-full max-w-md text-xs uppercase text-text-muted">
        {t('adventure.minigames.contradictionSpotter.yourFacts')}
      </div>

      <div className="flex w-full max-w-md flex-col gap-2">
        {state.factOptions.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => handlePick(opt.id)}
            className="rounded-lg border border-border bg-panel p-3 text-left text-sm text-text-primary hover:border-mint-500/50"
          >
            {pickLocale(opt.text)}
          </button>
        ))}
      </div>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
