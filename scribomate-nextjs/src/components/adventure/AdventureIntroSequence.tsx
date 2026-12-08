/**
 * AdventureIntroSequence — animated 3-block narrative onboarding.
 *
 * Rendered on first mount of an adventure (turnLog empty + skeleton.intro
 * present). Three blocks fade in sequentially with a vertical translate-in
 * effect; once the final block is visible the parent's `onComplete` is
 * called so it can enable the verb bar.
 *
 * Intentionally has NO skip button — the intro IS the experience. Players
 * who want to bypass it can simply take any action; replays after restart
 * see the intro again, which is the desired immersion behaviour.
 *
 * `instant` prop: when true, the component skips the animation and renders
 * all three blocks fully revealed on first paint. Used by the parent to
 * keep the intro pinned above the turnLog after the first action has been
 * taken — the static form mirrors the post-animation visual exactly.
 *
 * Fallback path: when `skeleton.intro` is undefined (older builds, or a
 * soft-failed build-intro pass), the parent renders the legacy empty-state
 * directly without mounting this component.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import type { AdventureIntro } from '@/shared/types/adventure.types';

interface AdventureIntroSequenceProps {
  intro: AdventureIntro;
  locale: 'de' | 'en';
  onComplete: () => void;
  instant?: boolean;
}

const BLOCK_DELAY_MS = 1000;
const COMPLETE_DELAY_MS = 1000;

export function AdventureIntroSequence({
  intro,
  locale,
  onComplete,
  instant = false,
}: AdventureIntroSequenceProps) {
  const [revealedCount, setRevealedCount] = useState(() => (instant ? 3 : 0));

  // Stabilise onComplete via ref so the run-once effect below does not need
  // it in its dependency list — parent passes a fresh inline arrow on every
  // render, which would otherwise reset the cascade on every parent re-render.
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (instant) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(setTimeout(() => setRevealedCount(1), 50));
    timers.push(setTimeout(() => setRevealedCount(2), BLOCK_DELAY_MS));
    timers.push(setTimeout(() => setRevealedCount(3), BLOCK_DELAY_MS * 2));
    timers.push(setTimeout(() => onCompleteRef.current(), BLOCK_DELAY_MS * 2 + COMPLETE_DELAY_MS));
    return () => {
      for (const t of timers) clearTimeout(t);
    };
    // Run-once on mount — `instant` is captured from initial props (parent
    // may flip it true→false after first action, but the static render is
    // already correct so no re-trigger needed).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const opening = intro.opening[locale] ?? intro.opening.de ?? intro.opening.en ?? '';
  const playerStanza =
    intro.playerStanza[locale] ?? intro.playerStanza.de ?? intro.playerStanza.en ?? '';
  const situation =
    intro.situation[locale] ?? intro.situation.de ?? intro.situation.en ?? '';

  const blockBase =
    'transition-all duration-700 ease-out whitespace-pre-wrap leading-relaxed';
  const hidden = 'opacity-0 translate-y-2';
  const shown = 'opacity-100 translate-y-0';

  // Atelier opening: first letter as a 2-line drop cap (~50 px italic
  // Lora). Implemented via the `::first-letter` pseudo-element (single text
  // node → testable via getByText, no split workaround). Float-left +
  // line-height = 44 px lets the cap overlap 2 body lines (22 px line-height);
  // from line 3 the text runs flush left again. Mock vocabulary from AS_FINAL.

  return (
    <div className="space-y-5 py-2 max-w-prose">
      <div
        className={`${blockBase} atelier-intro-drop-cap ${revealedCount >= 1 ? shown : hidden}`}
        style={{
          fontFamily: 'Lora, Georgia, serif',
          fontSize: 15.5,
          lineHeight: '22px',
          color: 'var(--color-text-primary)',
        }}
      >
        {opening}
      </div>
      <style>{`
        .atelier-intro-drop-cap::first-letter {
          font-family: Lora, Georgia, serif;
          font-style: italic;
          font-weight: 500;
          font-size: 50px;
          line-height: 44px;
          float: left;
          padding: 4px 8px 0 0;
          color: var(--color-violet-ink);
          text-shadow: 1px 1px 0 rgba(76, 29, 149, 0.18);
        }
      `}</style>
      <div
        className={`${blockBase} ${revealedCount >= 2 ? shown : hidden}`}
        style={{
          fontFamily: 'Lora, Georgia, serif',
          fontStyle: 'italic',
          fontWeight: 600,
          fontSize: 15.5,
          lineHeight: '22px',
          color: 'var(--color-violet-ink)',
        }}
      >
        {playerStanza}
      </div>
      <div
        className={`${blockBase} ${revealedCount >= 3 ? shown : hidden}`}
        style={{
          fontFamily: 'Lora, Georgia, serif',
          fontSize: 15.5,
          lineHeight: '22px',
          color: 'var(--color-text-primary)',
        }}
      >
        {situation}
      </div>
    </div>
  );
}

