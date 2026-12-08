/**
 * A | B compare toggle pill.
 *
 * Two-segment radiogroup. Click on the inactive segment switches the
 * active track instantly — the parent `<AudioComparePlayer />` flips the
 * underlying gain values in the Web Audio graph, so the position stays
 * sample-accurate.
 *
 * @since AM04 (A/B Compare Player)
 */

'use client';

import { useTranslation } from 'react-i18next';

export type ActiveTrack = 'A' | 'B';

export interface ABToggleProps {
  active: ActiveTrack;
  onChange: (track: ActiveTrack) => void;
  disabled?: boolean;
  className?: string;
}

export function ABToggle({ active, onChange, disabled, className }: ABToggleProps) {
  const { t } = useTranslation();
  const items: Array<{ key: ActiveTrack; label: string }> = [
    { key: 'A', label: `A · ${t('audioCompare.original', 'Original')}` },
    { key: 'B', label: `B · ${t('audioCompare.mastered', 'Gemastert')}` },
  ];

  return (
    <div
      role="radiogroup"
      aria-label={t('audioCompare.title', 'Vergleich Original ↔ Gemastert')}
      className={`inline-flex rounded-md border border-border bg-surface overflow-hidden ${className ?? ''}`}
    >
      {items.map((item) => {
        const isActive = active === item.key;
        return (
          <button
            key={item.key}
            type="button"
            role="radio"
            aria-checked={isActive}
            disabled={disabled}
            onClick={() => onChange(item.key)}
            className={
              isActive
                ? // NOTE: cannot use `text-primary` here — Tailwind has a
                  // colliding `'text-primary': var(--color-text-primary)`
                  // mapping (Carbon Black) that wins over the `primary` brand
                  // colour. Use the literal violet palette like the rest of
                  // the codebase.
                  'px-3 py-1 text-xs font-medium bg-violet-500/20 text-violet-600 dark:text-violet-400 disabled:opacity-50'
                : 'px-3 py-1 text-xs text-text-secondary hover:bg-highlight-hover disabled:opacity-50'
            }
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
