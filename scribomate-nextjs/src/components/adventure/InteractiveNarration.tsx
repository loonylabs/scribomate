/**
 * InteractiveNarration — clickable narration renderer.
 *
 * The LLM marks entities directly inline in the narration text using
 * `[[id|displayText]]` markers (parser + sanitiser in
 * `@/lib/services/adventure/inlineMentions`). The frontend turns each
 * valid marker into an underline-dotted clickable span. Same approach
 * for canned skeleton texts (look responses, gate messages, dare/use
 * narrations) — markers are produced at build time and survive into
 * the run-time render path unchanged.
 *
 * Clickability rule: a hotspot is clickable iff the turn that produced
 * it happened in the player's CURRENT location. Otherwise the markers
 * are rendered as plain display text (no underline, no click handler).
 *
 * Newly unlocked locations are surfaced as separate "Neuer Weg:"-pills
 * BELOW the text via the structured `newlyUnlockedLocations` array
 * (engine-computed from the beat-gate diff, not LLM-emitted). They
 * appear only in the turn where the unlock happened.
 */
'use client';

import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { parseInlineMentions } from '@/lib/services/adventure/inlineMentions';
import type { MinigameMarkerContextType } from '@/lib/services/adventure/inlineMentions';
import type { AdventureSkeleton } from '@/shared/types/adventure.types';
import type { Locale } from '@/lib/i18n/locale';

export interface InteractiveNarrationProps {
  text: string;
  /**
   * Location ids that became newly reachable in the turn this narration
   * belongs to (engine-computed from `requiredBeatId` transitions, filtered
   * to adjacents of `turnLocationId`). Rendered as "Neuer Weg:"-pills.
   */
  newlyUnlockedLocations?: string[];
  skeleton: AdventureSkeleton;
  /** Locale to pick location names from skeleton i18n records. */
  locale: Locale;
  /** Location this turn happened in. Drives the clickability gate. */
  turnLocationId?: string;
  /** Player's current location. */
  currentLocationId: string;
  /** Active verb in the verb-bar — null when no verb is selected. */
  selectedVerb: string | null;
  /** Disable all interaction (e.g. while a turn is in flight). */
  disabled?: boolean;
  /** Fired when the user clicks an entity hotspot in the text. */
  onEntityClick?: (entityId: string) => void;
  /** Fired when the user clicks a Gehe-zu hint pill below the text. */
  onLocationHintClick?: (locationId: string) => void;
  /**
   * Fired when the user clicks a `[[minigame:<type>:<id>|…]]` inline-marker
   * — opens the matching minigame overlay locally. No verb-required (the
   * marker IS the commitment to play). Marker is rendered as a dedicated
   * pill-style button, distinct from entity hotspots.
   */
  onMinigameMarkerClick?: (
    contextType: MinigameMarkerContextType,
    contextId: string,
  ) => void;
}

export function InteractiveNarration({
  text,
  newlyUnlockedLocations,
  skeleton,
  locale,
  turnLocationId,
  currentLocationId,
  selectedVerb,
  disabled = false,
  onEntityClick,
  onLocationHintClick,
  onMinigameMarkerClick,
}: InteractiveNarrationProps) {
  const { t } = useTranslation();

  // A turn is clickable when it happened in the player's current location.
  // Turns from earlier visits render plain so the user can't dispatch
  // actions against a location they no longer stand in.
  const isClickable =
    !!turnLocationId && turnLocationId === currentLocationId;

  const segments = useMemo(() => parseInlineMentions(text), [text]);

  const hintLocations = useMemo(() => {
    if (!isClickable || !newlyUnlockedLocations || newlyUnlockedLocations.length === 0) {
      return [];
    }
    const seen = new Set<string>();
    const out: { id: string; name: string }[] = [];
    for (const id of newlyUnlockedLocations) {
      if (seen.has(id)) continue;
      seen.add(id);
      const loc = skeleton.locations.find((l) => l.id === id);
      if (!loc || loc.id === currentLocationId) continue;
      const name = loc.name?.[locale] ?? loc.name?.de ?? loc.id;
      out.push({ id: loc.id, name });
    }
    return out;
  }, [isClickable, newlyUnlockedLocations, skeleton, locale, currentLocationId]);

  return (
    <div>
      <div
        className="whitespace-pre-wrap"
        style={{
          fontFamily: 'Lora, Georgia, serif',
          fontSize: 15.5,
          lineHeight: '26px',
          color: 'var(--color-text-primary)',
        }}
      >
        {segments.map((seg, i) => {
          if (seg.kind === 'text') {
            return <React.Fragment key={i}>{seg.text}</React.Fragment>;
          }
          // Minigame markers — dedicated pill-style button. Always clickable
          // when an onMinigameMarkerClick handler is wired, regardless of
          // `isClickable` (Retry-Komfort > Location-Strictness in V1).
          if (seg.kind === 'minigame') {
            if (!onMinigameMarkerClick) {
              return <React.Fragment key={i}>{seg.text}</React.Fragment>;
            }
            return (
              <button
                key={i}
                type="button"
                onClick={() => {
                  if (disabled) return;
                  onMinigameMarkerClick(seg.contextType, seg.contextId);
                }}
                disabled={disabled}
                className="inline-flex items-center gap-1 px-3 py-1 mt-1 rounded-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  border: '1.4px dashed var(--color-violet-ink)',
                  background: 'rgba(76,29,149,0.06)',
                  color: 'var(--color-violet-ink)',
                  fontFamily: 'Lora, Georgia, serif',
                  fontStyle: 'italic',
                  fontWeight: 500,
                  fontSize: 13,
                }}
              >
                {seg.text}
              </button>
            );
          }
          // Non-clickable turns: render the display text as plain prose.
          if (!isClickable) {
            return <React.Fragment key={i}>{seg.text}</React.Fragment>;
          }
          const handleClick = () => {
            if (disabled) return;
            onEntityClick?.(seg.id);
          };
          return (
            <button
              key={i}
              type="button"
              onClick={handleClick}
              disabled={disabled || !selectedVerb}
              className="transition-colors disabled:cursor-default"
              style={{
                background: 'transparent',
                border: 'none',
                padding: '0 1px 1px 1px',
                fontFamily: 'Lora, Georgia, serif',
                fontStyle: 'italic',
                fontSize: 'inherit',
                color: 'var(--color-violet-ink)',
                borderBottom: '1.5px solid var(--color-violet-ink)',
                cursor: selectedVerb && !disabled ? 'pointer' : 'default',
              }}
              title={
                selectedVerb
                  ? undefined
                  : t(
                      'adventure.game.pick_verb_first',
                      'Wähle erst ein Verb, dann klick mich an.',
                    )
              }
            >
              {seg.text}
            </button>
          );
        })}
      </div>
      {hintLocations.length > 0 && (
        <div className="mt-2 flex items-center gap-1.5 flex-wrap">
          <span
            style={{
              fontFamily: 'Lora, Georgia, serif',
              fontStyle: 'italic',
              fontSize: 11.5,
              color: 'var(--color-text-muted)',
            }}
          >
            {t('adventure.game.new_route_label', 'Neuer Weg:')}
          </span>
          {hintLocations.map((loc) => (
            <button
              key={loc.id}
              type="button"
              onClick={() => onLocationHintClick?.(loc.id)}
              disabled={disabled || !onLocationHintClick}
              className="inline-flex items-center gap-1 transition-colors disabled:cursor-default"
              style={{
                background: 'transparent',
                border: 'none',
                padding: '0 1px 1px 1px',
                fontFamily: 'Lora, Georgia, serif',
                fontStyle: 'italic',
                fontWeight: 500,
                fontSize: 13,
                color: 'var(--color-violet-ink)',
                borderBottom: '1.5px solid var(--color-violet-ink)',
              }}
            >
              <ArrowRight className="h-3 w-3" />
              {loc.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
