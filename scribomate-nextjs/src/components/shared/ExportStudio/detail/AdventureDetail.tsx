/**
 * AdventureDetail Component
 *
 * Detail-page in the Export Studio for Adventure Mode:
 *   - Lists 1-3 hooks from book_data.adventures.hooks[]
 *   - Per hook: playtime hint (~15/30/45 min) derived from naturalSize
 *   - "Adventure erstellen" button → triggers BUILD pipeline
 *   - Once built: "Spielen" button → navigates OUT to /adventure/[id]
 *   - Permanent age-gate banner when ineligible
 */

'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Clock,
  Lightbulb,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  AlertCircle,
  UserCircle2,
} from 'lucide-react';
import { useExportStudio } from '../ExportStudioContext';
import { AdventureBuildProgress } from './AdventureBuildProgress';
import { GENRE_ICON } from './genreIcon';
import { useBookCharacters } from '@/lib/hooks/useBookCharacters';
import { markSheetReopenOnReturn } from '@/lib/exportSheet/reopenFlag';
import { useAdventureDeadEndProbe } from '@/lib/hooks/adventure/useAdventureDeadEndProbe';
import { RebuildConfirmDialog } from '@/components/adventure/RebuildConfirmDialog';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { logger } from '@/lib/logging';
import type { AdventureHook, AdventureEligibleAgeGroup } from '@/shared/types/adventure.types';
import { isAdventureEligibleAgeGroup } from '@/shared/types/adventure.types';
import { PLAYTIME_MIN } from '@/lib/services/adventure/sizing';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';
import { EstimatedCostHint } from '@/components/shared/EstimatedCostHint';
import { estimateAdventureBuildRealisticCredits } from '@/lib/quota/estimators/realistic/adventureBuild';

import { apiFetch } from '@/lib/api/apiFetch';
export function AdventureDetail() {
  const { t } = useTranslation();
  const { adventure, bookLanguage, bookId } = useExportStudio();
  // Server-loader join (cnt_book_entities + cnt_entities) — independent of
  // `book_data.illustration.characters`, which is empty when the user has
  // never started the illustration flow (Adventures live in the Simple tab,
  // so this is the common case).
  const { characters: bookCharacters } = useBookCharacters(bookId);

  if (!adventure) return null;

  const {
    isLoading,
    eligibility,
    hooks,
    isPlayable,
    adventuresByHook,
    isBuilding,
    isExtracting,
    prepProgress,
    ensureExtracted,
    buildAdventure,
    activeBuildHookId,
    buildProgress,
  } = adventure;

  // Reload-fall: when the user reloads on the detail-view directly,
  // the card-click trigger never fired. Trigger here as well — the hook
  // no-ops when already extracted, in flight, or age-gated.
  useEffect(() => {
    if (!isLoading) {
      void ensureExtracted();
    }
  }, [isLoading, ensureExtracted]);

  return (
    <div className="p-4 max-w-3xl mx-auto">
      <header className="mb-6">
        <h2 className="text-xl font-semibold text-text-primary mb-1">
          {t('adventure.detail.title', 'Abenteuer in diesem Buch')}
        </h2>
        <p className="text-sm text-text-secondary">
          {t('adventure.detail.intro', 'Wähle ein Abenteuer und stürze dich in deine Geschichte.')}
        </p>
      </header>

      {!eligibility.eligible && (
        <div className="mb-6 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-text-primary mb-1">
              {t('adventure.card.age_gate.title', 'Spielen empfohlen ab 8 Jahren')}
            </h3>
            <p className="text-sm text-text-secondary">
              {t('adventure.card.age_gate.body', {
                age: eligibility.ageGroup ?? '?',
                defaultValue:
                  'Dieses Buch ist für Kinder von {{age}} Jahren erstellt. Das Spielen mit Würfeln und Quests würde die Lesefreude in diesem Alter eher belasten als unterstützen.',
              })}
            </p>
          </div>
        </div>
      )}

      {/* Friendly adult-support hint for '7-8' books — they are eligible
          but the child likely cannot read fluently yet and may need help
          on tricky puzzles. Distinct visual language from the amber gate
          banner above (mint + lightbulb signals "tip", not "warning"). */}
      {eligibility.eligible && eligibility.ageGroup === '7-8' && (
        <div className="mb-6 rounded-lg border border-mint-500/40 bg-mint-500/10 p-4 flex items-start gap-3">
          <Lightbulb className="h-5 w-5 text-mint-500 flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-text-primary mb-1">
              {t('adventure.detail.adult_support.title', 'Spielen mit Unterstützung')}
            </h3>
            <p className="text-sm text-text-secondary">
              {t(
                'adventure.detail.adult_support.body',
                'Dieses Adventure ist für 7-8-Jährige. Wahrscheinlich braucht das Kind beim Lesen oder bei kniffligen Stellen Hilfe von einem Erwachsenen — spielt am besten zusammen!',
              )}
            </p>
          </div>
        </div>
      )}

      {isLoading && (
        <div className="flex items-center justify-center py-10 text-text-muted">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      )}

      {!isLoading && isExtracting && hooks.length === 0 && (
        <div className="flex flex-col items-center justify-center py-10 gap-3 text-text-secondary">
          <Loader2 className="h-6 w-6 animate-spin text-violet-500" />
          <p className="text-sm">
            {prepProgress?.currentPhase === 'compress'
              ? t(
                  'adventure.detail.preparing_compress',
                  `Lese Buch (${prepProgress.compressedCount}/${prepProgress.totalCompress} Abschnitte vorbereitet) …`,
                )
              : prepProgress?.currentPhase === 'extract'
                ? t(
                    'adventure.detail.preparing_extract',
                    'Suche nach spielbaren Abenteuern in deinem Buch …',
                  )
                : t(
                    'adventure.detail.extracting',
                    'Suche nach spielbaren Abenteuern in deinem Buch …',
                  )}
          </p>
        </div>
      )}

      {!isLoading && !isExtracting && eligibility.eligible && !isPlayable && hooks.length === 0 && (
        <div className="rounded-lg border border-border bg-panel p-6 text-center text-text-secondary">
          {t('adventure.card.status.no_hooks', 'Keine spielbaren Abenteuer in diesem Buch')}
        </div>
      )}

      {!isLoading && hooks.length > 0 && (
        <div className="space-y-3">
          {hooks.map((hook) => (
            <HookCard
              key={hook.id}
              hook={hook}
              bookId={bookId}
              bookLanguage={bookLanguage}
              bookCharacters={bookCharacters}
              adventure={adventuresByHook[hook.id]}
              eligible={eligibility.eligible}
              ageGroup={
                isAdventureEligibleAgeGroup(eligibility.ageGroup) ? eligibility.ageGroup : null
              }
              isBuilding={isBuilding}
              onBuild={() => buildAdventure(hook.id)}
              isActiveBuild={activeBuildHookId === hook.id}
              buildProgress={activeBuildHookId === hook.id ? buildProgress : null}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface HookCardProps {
  hook: AdventureHook;
  bookId: string;
  bookLanguage: string;
  /** May be null while the API call is in flight; falsy → archetype-only fallback. */
  bookCharacters: CharacterDetail[] | null;
  adventure: ReturnType<typeof useExportStudio>['adventure'] extends infer A
    ? A extends { adventuresByHook: infer M }
      ? M extends Record<string, infer V>
        ? V | undefined
        : never
      : never
    : never;
  eligible: boolean;
  /** Resolved eligible age group from the book — drives the realistic
   *  pre-click credit estimate (beat range scales with maturity). Null
   *  when the book isn't eligible (no estimate is shown in that case). */
  ageGroup: AdventureEligibleAgeGroup | null;
  isBuilding: boolean;
  onBuild: () => void | Promise<unknown>;
  /** True when THIS hook is the one currently building. */
  isActiveBuild: boolean;
  /** Live progress view-model when isActiveBuild; null otherwise. */
  buildProgress: import('@/lib/services/adventure/adventureBuildMapper').AdventureBuildViewModel | null;
}

function HookCard({
  hook,
  bookId,
  bookLanguage,
  bookCharacters,
  adventure,
  eligible,
  ageGroup,
  isBuilding,
  onBuild,
  isActiveBuild,
  buildProgress,
}: HookCardProps) {
  const { t } = useTranslation();
  const router = useRouter();

  const locale = (bookLanguage === 'en' ? 'en' : 'de') as 'de' | 'en';
  const title = hook.title[locale] ?? hook.title.de ?? '(?)';
  const pitch = hook.pitch[locale] ?? hook.pitch.de ?? '';
  const playtimeMin = PLAYTIME_MIN[hook.naturalSize];

  const status = adventure?.build_status ?? 'none';
  const isReady = status === 'ready';
  // Building state can come from EITHER the live pipeline-progress
  // (active build right now, even before cnt_adventures has caught up)
  // OR the domain row (after refresh / reload-resume).
  const isThisBuilding = isActiveBuild || status === 'building';
  const isFailed = status === 'failed';

  const handleBuild = () => {
    if (!eligible || isBuilding) return;
    void onBuild();
  };

  // Re-build flow — Shift+Click on "Spielen" OR click on secondary
  // "Neu erstellen" button. Deletes the existing adventure (CASCADE
  // wipes sessions) and triggers a fresh build via onBuild(hookId).
  const [rebuildOpen, setRebuildOpen] = useState(false);
  const [rebuildPending, setRebuildPending] = useState(false);
  const adventureId = adventure?.id;
  const isDeadEnd = useAdventureDeadEndProbe(adventureId, isReady);

  const openRebuild = () => {
    if (rebuildPending) return;
    setRebuildOpen(true);
  };

  const handleConfirmRebuild = async () => {
    if (!adventureId || rebuildPending) return;
    setRebuildPending(true);
    try {
      const res = await apiFetch(`/api/adventure/${adventureId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`DELETE adventure failed (${res.status}): ${errBody.slice(0, 200)}`);
      }
      setRebuildOpen(false);
      void onBuild();
    } catch (err) {
      logger.error('[AdventureDetail] rebuild failed', {
        context: 'AdventureDetail',
        metadata: { adventureId, err: (err as Error).message },
      });
    } finally {
      setRebuildPending(false);
    }
  };

  const handlePlayClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.shiftKey) {
      e.preventDefault();
      openRebuild();
      return;
    }
    if (isDeadEnd) {
      // Disabled state — extra safety against keyboard activation.
      return;
    }
    markSheetReopenOnReturn(bookId);
    router.push(`/adventure/${adventureId}`);
  };

  // "Du spielst als"-Badge — prominent display of the player character
  // for this hook. EXTRACT may pick a side character (≠ protagonist), so
  // this is part of the hook's value proposition.
  const playerArchetypeText =
    hook.playerArchetype?.[locale] ?? hook.playerArchetype?.de ?? '';
  const isSidePerspective =
    hook.playerEntityId && hook.playerEntityId !== hook.protagonistEntityId;
  // Resolve the entity id to a human name. `hook.playerEntityId` is a
  // `cnt_entities.id` (set by EXTRACT from CharacterDetail.entityId), so
  // we match against the canonical character list from `useBookCharacters`
  // (which reads `cnt_book_entities` + `cnt_entities` server-side). The
  // archetype is the LLM-generated emotional pitch and stays as a sub-line
  // below the name. While the API call is in flight, hide the name row
  // (no UUID flash) and show the archetype alone as a graceful fallback.
  const playerNameMatch = bookCharacters?.find(
    (c) => c.entityId === hook.playerEntityId,
  )?.name;
  const playerName = playerNameMatch ?? null;

  const genreLabel = t(`adventure.genre.${hook.adventureGenre}`);
  const GenreIcon = GENRE_ICON[hook.adventureGenre];

  return (
    <article className="rounded-lg border border-border bg-panel p-4">
      <header className="mb-2">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-highlight px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-text-secondary">
            {GenreIcon ? <GenreIcon className="h-3 w-3" aria-hidden /> : null}
            {genreLabel}
          </span>
        </div>
        <h3 className="font-semibold text-text-primary">{title}</h3>
        <p className="text-sm text-text-secondary mt-1">{pitch}</p>
        <div className="mt-2 flex items-center gap-1.5 text-xs text-text-muted">
          <Clock className="h-3.5 w-3.5" />
          <span>
            {t('adventure.detail.playtime', {
              minutes: playtimeMin,
              defaultValue: 'Spielzeit: ~{{minutes}} Min',
            })}
          </span>
        </div>
      </header>

      {(playerName || playerArchetypeText) && (
        <div className="mt-3 flex items-center gap-3 rounded-md border border-violet-200 bg-violet-50 px-3 py-2 dark:border-violet-800 dark:bg-violet-950/30">
          <UserCircle2 className="h-7 w-7 shrink-0 text-violet-600 dark:text-violet-300" />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-medium uppercase tracking-wide text-violet-600 dark:text-violet-300">
              {t('adventure.detail.youPlayAs', 'Du spielst als')}
              {isSidePerspective && (
                <span className="ml-2 inline-block rounded-full bg-violet-200 px-1.5 py-0 text-[10px] text-violet-700 dark:bg-violet-800 dark:text-violet-200">
                  {t('adventure.detail.sidePerspective', 'Andere Perspektive')}
                </span>
              )}
            </div>
            {playerName && (
              <div className="text-sm font-semibold text-text-primary truncate">
                {playerName}
              </div>
            )}
            {playerArchetypeText && (
              <div className="text-xs text-text-secondary mt-0.5 line-clamp-2">
                {playerArchetypeText}
              </div>
            )}
          </div>
        </div>
      )}

      <footer className="mt-4 flex flex-wrap items-center gap-3">
        {!isReady && !(isThisBuilding && buildProgress) && (
          <button
            type="button"
            onClick={handleBuild}
            disabled={!eligible || isBuilding || isThisBuilding}
            className="inline-flex items-center gap-2 rounded-md bg-violet-500 text-white px-3 py-1.5 text-sm font-medium hover:bg-violet-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isThisBuilding ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('adventure.card.status.building', 'Erstellung läuft …')}
              </>
            ) : isFailed ? (
              <>
                <Sparkles className="h-4 w-4" />
                {t('adventure.detail.retry_button', 'Nochmal versuchen')}
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                {t('adventure.detail.build_button', 'Adventure erstellen')}
              </>
            )}
          </button>
        )}

        {!isReady && !isThisBuilding && eligible && ageGroup && (
          <EstimatedCostHint
            credits={estimateAdventureBuildRealisticCredits({ ageGroup })}
            locale={locale}
          />
        )}

        {isReady && adventure && (
          <>
            <RichTooltip
              content={t(
                'adventure.detail.play_tooltip',
                'Klick: spielen. Shift+Klick: Adventure neu erstellen.',
              )}
              size="compact"
            >
              <button
                type="button"
                onClick={handlePlayClick}
                disabled={isDeadEnd}
                className="inline-flex items-center gap-2 rounded-md bg-mint-500 text-white px-3 py-1.5 text-sm font-medium hover:bg-mint-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <Play className="h-4 w-4" />
                {t('adventure.detail.play_button', 'Spielen')}
              </button>
            </RichTooltip>
            <button
              type="button"
              onClick={openRebuild}
              disabled={rebuildPending || isBuilding}
              className={
                isDeadEnd
                  ? 'inline-flex items-center gap-2 rounded-md bg-amber-500 text-white px-3 py-1.5 text-sm font-medium hover:bg-amber-600 disabled:opacity-50 transition-colors'
                  : 'inline-flex items-center gap-2 rounded-md border border-border bg-panel px-3 py-1.5 text-sm text-text-secondary hover:bg-highlight-hover disabled:opacity-50 transition-colors'
              }
              aria-label={t('adventure.detail.rebuild_button', 'Adventure neu erstellen')}
              title={t('adventure.detail.rebuild_button', 'Adventure neu erstellen')}
            >
              <RefreshCw className="h-4 w-4" />
              <span className="hidden sm:inline">
                {t('adventure.detail.rebuild_button', 'Adventure neu erstellen')}
              </span>
            </button>
          </>
        )}

        {isReady && isDeadEnd && (
          <div className="basis-full flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400 italic">
            <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
            <span>
              {t(
                'adventure.detail.dead_end_hint',
                'Das Abenteuer scheint hier festzustecken. Du kannst es neu erstellen — dein Spielstand geht dabei verloren.',
              )}
            </span>
          </div>
        )}

        {isFailed && adventure?.build_error && (
          <div className="flex items-center gap-2 text-sm text-red-500">
            <AlertCircle className="h-4 w-4" />
            <span>{adventure.build_error}</span>
          </div>
        )}
      </footer>

      {isThisBuilding && buildProgress && (
        <AdventureBuildProgress view={buildProgress} />
      )}

      {isReady && adventureId && (
        <RebuildConfirmDialog
          open={rebuildOpen}
          onClose={() => setRebuildOpen(false)}
          onConfirm={handleConfirmRebuild}
          adventureTitle={title}
          isPending={rebuildPending}
        />
      )}
    </article>
  );
}

