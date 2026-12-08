import React from 'react';
import { InkLink } from './InkLink';

type Tone = 'ink' | 'cream';

interface ActionsInkProps {
  leftLabel: React.ReactNode;
  rightLabel: React.ReactNode;
  onLeft?: () => void;
  onRight?: () => void;
  tone?: Tone;
}

export function ActionsInk({
  leftLabel,
  rightLabel,
  onLeft,
  onRight,
  tone = 'ink',
}: ActionsInkProps) {
  const variant = tone === 'cream' ? 'cream' : 'primary';
  const ornamentColor = tone === 'cream' ? 'rgba(253,251,247,0.55)' : 'rgba(76,29,149,0.45)';
  const dotColor = tone === 'cream' ? '#fdfbf7' : 'var(--color-violet-ink)';

  return (
    <div className="flex items-center justify-between gap-3">
      <InkLink variant={variant} size="lg" onClick={onLeft}>
        {leftLabel}
      </InkLink>
      <span className="flex items-center gap-2.5" aria-hidden="true">
        <span style={{ width: 22, height: 1.5, background: ornamentColor, display: 'block' }} />
        <span
          className="font-serif font-semibold"
          style={{ fontSize: 22, color: dotColor, lineHeight: 0.5 }}
        >
          ·
        </span>
        <span style={{ width: 22, height: 1.5, background: ornamentColor, display: 'block' }} />
      </span>
      <InkLink variant={variant} size="lg" onClick={onRight}>
        {rightLabel}
      </InkLink>
    </div>
  );
}
