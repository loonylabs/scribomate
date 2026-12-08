'use client';

/**
 * AdventureBuildProgress — inline progress panel inside an Adventure HookCard.
 *
 * Pure view-component: receives the live AdventureBuildViewModel from
 * useAdventureExport (Pattern B), renders phase label + rotating wait-quote
 * + progress bar. No own subscriptions — the parent hook owns the single
 * usePipelineJob subscription per book.
 *
 * Mirrors the Story Spark pattern: phase label + rotating wait-quote +
 * progress bar.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import type {
  AdventureBuildPhase,
  AdventureBuildViewModel,
} from '@/lib/services/adventure/adventureBuildMapper';

interface Props {
  view: AdventureBuildViewModel;
}

const PHASE_LABEL: Record<AdventureBuildPhase, { de: string; en: string }> = {
  'load-context': { de: 'Buch und Charaktere lesen', en: 'Reading book + characters' },
  'build-beats': { de: 'Dramaturgie entwerfen', en: 'Drafting the beats' },
  'build-cast': { de: 'Figuren entwerfen', en: 'Drafting NPCs' },
  'build-map': { de: 'Welt bauen', en: 'Building the world' },
  'build-items': { de: 'Gegenstände entwerfen', en: 'Designing items' },
  'build-interactables': { de: 'Hotspots bauen', en: 'Building hotspots' },
  'build-self': { de: 'Innere Stimme entwerfen', en: 'Designing inner voice' },
  'validate': { de: 'Lösbarkeit prüfen', en: 'Checking solvability' },
  'persist': { de: 'Speichern …', en: 'Saving …' },
  'done': { de: 'Fertig', en: 'Done' },
  // Legacy aliases — pre-split pipelines still in flight render these labels.
  'build-world': { de: 'Welt + Figuren bauen', en: 'Building world + NPCs' },
  'build-actions': { de: 'Aktionen + Gegenstände', en: 'Items + interactions' },
};

const WAIT_QUOTES: Record<AdventureBuildPhase, { de: string[]; en: string[] }> = {
  'load-context': {
    de: ['Die Geschichte wird studiert.', 'Notizen zu Figuren werden gesammelt.'],
    en: ['Studying the story.', 'Gathering notes on the characters.'],
  },
  'build-beats': {
    de: [
      'Der erste Beat schlägt an.',
      'Ein Hindernis stellt sich der Heldin in den Weg.',
      'Das Ende der Quest sucht seine Form.',
      'Spielzüge werden gezählt.',
      'Sieg- und Verlustbedingung wägen einander ab.',
    ],
    en: [
      'The first beat begins.',
      'An obstacle blocks the hero.',
      'The ending searches for its shape.',
      'Beats are being counted.',
      'Win and loss conditions weigh against each other.',
    ],
  },
  'build-cast': {
    de: [
      'Eine NPC räuspert sich.',
      'Eine zweite Figur bittet um einen Auftritt.',
      'Stimmen werden verteilt.',
    ],
    en: [
      'An NPC clears their throat.',
      'A second character asks for a part.',
      'Voices are being cast.',
    ],
  },
  'build-map': {
    de: [
      'Schauplätze öffnen ihre Türen.',
      'Wege zwischen Orten werden gezeichnet.',
      'Hotspots werden auf der Karte markiert.',
    ],
    en: [
      'Locations open their doors.',
      'Paths between places are being drawn.',
      'Hotspots are being marked on the map.',
    ],
  },
  'build-items': {
    de: [
      'Gegenstände werden auf die Karte gelegt.',
      'Ein Schlüssel sucht sein Schloss.',
      'Eine Truhe knarrt verheißungsvoll.',
    ],
    en: [
      'Items are being placed on the map.',
      'A key seeks its lock.',
      'A chest creaks invitingly.',
    ],
  },
  'build-interactables': {
    de: [
      'Eine Würfelprobe wird vorbereitet.',
      'Interaktionen werden geprüft.',
      'Hotspots erwachen.',
    ],
    en: [
      'A dice check is being prepared.',
      'Interactions are being checked.',
      'Hotspots come to life.',
    ],
  },
  'build-self': {
    de: [
      'Die innere Stimme räuspert sich.',
      'Eine alte Erinnerung wird befragt.',
      'Mut wird in Worte gefasst.',
    ],
    en: [
      'The inner voice clears its throat.',
      'An old memory is being consulted.',
      'Courage gets put into words.',
    ],
  },
  // Legacy aliases — keep quote-banks so pre-split in-flight pipelines render.
  'build-world': {
    de: [
      'Schauplätze öffnen ihre Türen.',
      'Eine NPC räuspert sich.',
      'Wege zwischen Orten werden gezeichnet.',
    ],
    en: [
      'Locations open their doors.',
      'An NPC clears their throat.',
      'Paths between places are being drawn.',
    ],
  },
  'build-actions': {
    de: [
      'Gegenstände werden auf die Karte gelegt.',
      'Eine Würfelprobe wird vorbereitet.',
      'Interaktionen werden geprüft.',
    ],
    en: [
      'Items are being placed on the map.',
      'A dice check is being prepared.',
      'Interactions are being checked.',
    ],
  },
  'validate': {
    de: [
      'Die Lösbarkeit wird durchgespielt.',
      'Sackgassen werden ausgeschlossen.',
      'Die Reihenfolge der Beats wird geprüft.',
    ],
    en: [
      'Solvability is being play-tested.',
      'Dead-ends are being ruled out.',
      'The beat order is being checked.',
    ],
  },
  'persist': {
    de: ['Skelett wird gespeichert.'],
    en: ['Saving the skeleton.'],
  },
  'done': {
    de: ['Bereit zum Spielen.'],
    en: ['Ready to play.'],
  },
};

function phaseLabel(view: AdventureBuildViewModel, locale: 'de' | 'en'): string {
  return PHASE_LABEL[view.currentPhase]?.[locale] ?? view.currentPhase;
}

function pickQuote(
  phase: AdventureBuildPhase,
  locale: 'de' | 'en',
  tick: number,
): string {
  const bank = WAIT_QUOTES[phase] ?? WAIT_QUOTES['build-beats'];
  const arr = bank[locale];
  if (arr.length === 0) return '';
  return arr[tick % arr.length]!;
}

export function AdventureBuildProgress({ view }: Props) {
  const { i18n, t } = useTranslation();
  const locale = (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de') as
    | 'de'
    | 'en';

  const progressPercent = Math.min(99, Math.max(2, view.progressPercent));
  const isTerminal = view.status === 'COMPLETED' || view.status === 'ERROR';

  const [quoteTick, setQuoteTick] = useState(0);
  useEffect(() => {
    if (isTerminal) return;
    const id = setInterval(() => setQuoteTick((q) => q + 1), 6_000);
    return () => clearInterval(id);
  }, [isTerminal]);

  useEffect(() => {
    setQuoteTick(0);
  }, [view.currentPhase]);

  const currentQuote = useMemo(
    () => pickQuote(view.currentPhase, locale, quoteTick),
    [view.currentPhase, locale, quoteTick],
  );

  if (isTerminal) {
    return null;
  }

  return (
    <div className="mt-3 w-full rounded-md border border-violet-500/30 bg-violet-500/5 p-3">
      <div className="flex items-center gap-2 mb-2">
        <Loader2 className="h-4 w-4 animate-spin text-violet-500" />
        <span className="text-sm font-medium text-text-primary">
          {phaseLabel(view, locale)}
        </span>
        {view.attemptNumber > 1 && (
          <span className="text-xs text-amber-500">
            {t('adventure.detail.retry_attempt', {
              n: view.attemptNumber,
              defaultValue: `(Versuch ${view.attemptNumber})`,
            })}
          </span>
        )}
        <span className="ml-auto text-[10px] tracking-[0.2em] text-text-muted uppercase">
          {progressPercent}%
        </span>
      </div>

      <div className="h-1.5 rounded-full bg-highlight overflow-hidden mb-3">
        <div
          className="h-full bg-gradient-to-r from-violet-500 to-pink-500 transition-all duration-700 ease-out"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <p
        key={`${view.currentPhase}-${quoteTick}`}
        className="font-serif italic text-text-muted text-xs leading-relaxed animate-fade-in"
      >
        {currentQuote}
      </p>
    </div>
  );
}
