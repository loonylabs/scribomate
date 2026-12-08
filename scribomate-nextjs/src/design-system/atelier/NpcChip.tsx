import React from 'react';

interface NpcChipProps {
  id: string;
  name: string;
  /** Player-self variant: mint border + self indicator. */
  isSelf?: boolean;
  /** Visual active marker (e.g. last addressed). */
  active?: boolean;
  /** Clickable — becomes the target picker when a verb is selected. */
  onClick?: () => void;
  disabled?: boolean;
  ariaLabel?: string;
}

/**
 * Atelier NPC chip: compact pill with a small initial disc
 * (colour deterministic from `id`), name in Lora italic, optional
 * avatar image override.
 *
 * Mock vocabulary from AS_FINAL: rounded, 1.4 px violet-ink border, mint border
 * for self. Very compact (~26 px height), wraps horizontally.
 */
export function NpcChip({
  id,
  name,
  isSelf = false,
  active = false,
  onClick,
  disabled = false,
  ariaLabel,
}: NpcChipProps) {
  const color = colorFromId(id);
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  const borderColor = isSelf
    ? 'var(--color-mint-dark)'
    : 'var(--color-violet-ink)';
  // As in the mock: white/cream background (Atelier card), not a transparent tint.
  const bgColor = 'var(--color-surface)';

  const baseStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '3px 8px 3px 3px',
    border: `1.4px solid ${borderColor}`,
    borderRadius: 2,
    background: bgColor,
    cursor: onClick && !disabled ? 'pointer' : 'default',
    opacity: disabled ? 0.4 : 1,
    flexShrink: 0,
    transition: 'box-shadow 200ms ease, border-color 200ms ease',
    boxShadow: active
      ? '0 0 10px rgba(76,29,149,0.45)'
      : '0 1px 2px rgba(60,40,20,0.15)',
    color: 'inherit',
    font: 'inherit',
  };

  const inner = (
    <>
      <span
        aria-hidden="true"
        style={{
          width: 20,
          height: 20,
          borderRadius: '50%',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'Lora, serif',
          fontStyle: 'italic',
          fontWeight: 600,
          fontSize: 11,
          color: '#fef9ef',
          background: `radial-gradient(circle at 38% 30%, ${color}dd, ${color}88)`,
          flexShrink: 0,
        }}
      >
        {initial}
      </span>
      <span
        style={{
          fontFamily: 'Lora, serif',
          fontStyle: 'italic',
          fontWeight: 500,
          fontSize: 12.5,
          color: 'var(--color-text-primary)',
          lineHeight: 1,
        }}
      >
        {name}
      </span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={ariaLabel ?? name}
        style={baseStyle}
      >
        {inner}
      </button>
    );
  }

  return (
    <span style={baseStyle} aria-label={ariaLabel ?? name}>
      {inner}
    </span>
  );
}

// Deterministic pastel color from a string id. Stable across renders.
// Returns a 6-digit hex so callers can append an alpha-suffix (`${color}dd`).
function colorFromId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash << 5) - hash + id.charCodeAt(i);
    hash |= 0;
  }
  const hue = Math.abs(hash) % 360;
  return hslToHex(hue, 55, 50);
}

function hslToHex(h: number, s: number, l: number): string {
  const sN = s / 100;
  const lN = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sN * Math.min(lN, 1 - lN);
  const f = (n: number) => {
    const c = lN - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
