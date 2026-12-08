'use client';

/**
 * MiraTagesBriefSheet — the "Tagesbrief" (daily letter) dashboard snippet
 * between AtelierBookHero and AtelierRecentGallery. Self-renders null when
 * there is nothing to show.
 *
 * Three states:
 *   - isFirstVisit        → WaxSeal + violet pulse-dot + "Dein Starter-Deck
 *                            wartet." ("your starter deck is waiting"; taps
 *                            through to /mira-cards Hub → WelcomeSheet →
 *                            starter-pack grant)
 *   - packWaitingToday    → WaxSeal + red pulse-dot + "Ein Päckchen wartet."
 *                            ("a pack is waiting")
 *   - packOpenedToday     → OpenedLetterGlyph + mint check + "Päckchen
 *                            geöffnet." ("pack opened") with "+{count} Karten ·
 *                            heute Morgen, {hh:mm}" ("+N cards · this morning")
 *
 * The first-visit variant ensures new users have an entry point to Mira —
 * the dashboard snippet is the only discovery surface (no menu link).
 */

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  MaterialSheet,
  AtelierEyebrow,
  WaxSeal,
  OpenedLetterGlyph,
} from '@/design-system/atelier';
import { useMiraState } from '@/lib/hooks/mira/useMiraState';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';

export function MiraTagesBriefSheet() {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const { state, isLoading } = useMiraState();
  const { isOnline } = useOnlineStatus();

  const openedAtTime = useMemo(() => {
    if (!state?.packOpenedAt) return null;
    try {
      return new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'de-DE', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: state.timezone,
      }).format(new Date(state.packOpenedAt));
    } catch {
      return null;
    }
  }, [state?.packOpenedAt, state?.timezone, i18n.language]);

  if (isLoading || !state) return null;

  // Four mutually exclusive states. firstVisit has top priority so the
  // dashboard snippet acts as Mira's discovery surface for new users.
  // waitingOffline replaces waiting when the user is offline: the pack
  // route is OfflineGate'd so tapping the regular waiting CTA would land
  // on the offline-fallback page. Instead we route to the Hub (deck
  // browsing works offline).
  const showFirstVisit = state.isFirstVisit;
  const showWaitingOnline = !showFirstVisit && state.packWaitingToday && isOnline;
  const showWaitingOffline = !showFirstVisit && state.packWaitingToday && !isOnline;
  const showWaiting = showWaitingOnline || showWaitingOffline;
  const showOpened = !showFirstVisit && !state.packWaitingToday && state.packOpenedToday;
  if (!showFirstVisit && !showWaiting && !showOpened) return null;

  const handleTap = () => {
    // FirstVisit + Opened + WaitingOffline all navigate to the Mira Hub
    // (WelcomeSheet appears automatically on Hub if deckCount === 0).
    // Only WaitingOnline jumps directly to the pack-open animation.
    router.push(showWaitingOnline ? '/mira-cards/pack' : '/mira-cards');
  };

  return (
    <div className="mx-auto w-full max-w-[480px] px-5 mt-4">
      <button type="button" onClick={handleTap} className="w-full text-left">
        <MaterialSheet tilt={0.6} withFold={false} className="px-5 py-4">
          <div className="flex items-center gap-3">
            <div style={{ flexShrink: 0, transform: 'rotate(-4deg)' }}>
              {showOpened ? (
                <OpenedLetterGlyph size={42} />
              ) : (
                <WaxSeal letter="M" size={36} rotate={0} />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <AtelierEyebrow>
                {showFirstVisit
                  ? t('miraCards.dashboard.firstVisit.eyebrow')
                  : t('miraCards.dashboard.eyebrow')}
              </AtelierEyebrow>
              <div
                className="font-serif font-medium italic text-text-primary mt-0.5"
                style={{ fontSize: 17, lineHeight: 1.15 }}
              >
                {showFirstVisit
                  ? t('miraCards.dashboard.firstVisit.title')
                  : showWaiting
                    ? t('miraCards.dashboard.title')
                    : t('miraCards.dashboard.opened.title')}
              </div>
              <div
                className="font-serif italic text-text-muted mt-px"
                style={{ fontSize: 12 }}
              >
                {showFirstVisit
                  ? t('miraCards.dashboard.firstVisit.subtitle')
                  : showWaitingOffline
                    ? t('miraCards.dashboard.waitingOffline.subtitle')
                    : showWaitingOnline
                      ? t('miraCards.dashboard.waiting.subtitle')
                      : t('miraCards.dashboard.opened.subtitle', {
                          count: state.packOpenedCardCount,
                          time: openedAtTime ?? '',
                        })}
              </div>
            </div>
            <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
              {showFirstVisit ? (
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: 'var(--color-violet-ink)',
                    boxShadow: '0 0 0 3px rgba(106,67,178,.18)',
                  }}
                />
              ) : showWaiting ? (
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: '#b54e2b',
                    boxShadow: '0 0 0 3px rgba(181,78,43,.18)',
                  }}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="inline-flex items-center justify-center font-sans font-bold"
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 999,
                    background: 'var(--color-mint-dark)',
                    color: '#edfcf9',
                    fontSize: 8,
                    lineHeight: '12px',
                  }}
                >
                  ✓
                </span>
              )}
              {/* Visual-only link (no <button> — outer button already owns the click target). */}
              <span
                className="inline-block font-serif italic font-medium border-b-[1.5px] text-violet-ink border-violet-ink text-sm pb-[1px]"
              >
                {showFirstVisit
                  ? t('miraCards.dashboard.firstVisit.cta')
                  : showWaitingOnline
                    ? t('miraCards.dashboard.openLink')
                    : t('miraCards.dashboard.opened.hubLink')}
              </span>
            </div>
          </div>
        </MaterialSheet>
        <div
          className="mt-1.5 text-center font-serif italic text-text-muted"
          style={{ fontSize: 11 }}
        >
          {showFirstVisit
            ? t('miraCards.dashboard.firstVisit.notation')
            : showWaitingOffline
              ? t('miraCards.dashboard.waitingOffline.notation')
              : showWaitingOnline
                ? t('miraCards.dashboard.waiting.notation')
                : t('miraCards.dashboard.opened.notation')}
        </div>
      </button>
    </div>
  );
}
