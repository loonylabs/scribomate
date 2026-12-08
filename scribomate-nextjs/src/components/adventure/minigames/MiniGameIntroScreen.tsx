'use client';

/**
 * MiniGameIntroScreen
 *
 * First phase of the modal lifecycle: shows the player the minigame's
 * title + "how to play" text + a generic animated background, with a
 * single "Los geht's" CTA. Click → MiniGameOverlay flips to the
 * 'playing' phase and the actual game component takes over.
 *
 * V1 has no kind-specific SVG previews — just the i18n strings the
 * game itself already carries (title + instruction). Pulls from
 * `adventure.minigames.<camelCaseKind>.{title,instruction}`. Falls
 * back to a generic line when the key is missing (e.g. a future
 * game-kind that hasn't been translated yet).
 */

import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import type { MiniGameKind } from '@/shared/types/adventure.minigames.types';

interface Props {
  kind: MiniGameKind;
  onStart: () => void;
}

/** kebab-case kind → camelCase i18n leaf. */
function kindToI18nKey(kind: MiniGameKind): string {
  return kind.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

export function MiniGameIntroScreen({ kind, onStart }: Props) {
  const { t } = useTranslation('translation');
  const leaf = kindToI18nKey(kind);
  const title = t(`adventure.minigames.${leaf}.title`, kind);
  const instruction = t(
    `adventure.minigames.${leaf}.instruction`,
    t('adventure.minigames.common.starting', 'Los geht’s …'),
  );

  return (
    <div className="relative flex flex-col items-center gap-6 p-8 text-center overflow-hidden">
      {/* Generic animated background — radial pulse, decorative only. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-60 animate-pulse-slow"
        style={{
          background:
            'radial-gradient(circle at 50% 30%, rgba(139,92,246,0.18) 0%, transparent 65%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center gap-5 w-full max-w-md">
        <h2 className="text-2xl font-bold text-text-primary">{title}</h2>

        <div className="w-full rounded-lg border border-border bg-panel/60 p-4">
          <div className="text-xs uppercase tracking-wider text-text-muted mb-1">
            {t('adventure.minigames.common.howToPlayHeading', 'So spielst du')}
          </div>
          <p className="text-sm text-text-secondary leading-relaxed">{instruction}</p>
        </div>

        <Button variant="cta" onClick={onStart} className="text-base px-6 py-2">
          {t('adventure.minigames.common.startButton', "Los geht's")}
        </Button>
      </div>
    </div>
  );
}
