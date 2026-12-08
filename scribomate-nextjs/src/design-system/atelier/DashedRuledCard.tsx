import React from 'react';

interface DashedRuledCardProps {
  children: React.ReactNode;
  /** 0 = left (strong violet), 1 = right (half burgundy) — purely decorative. */
  index: 0 | 1;
  topBand?: string;
  borderColor?: string;
  spineColor?: string;
  /** Optional stamp in the top-right corner (e.g. <Stamp .../>). */
  stampSlot?: React.ReactNode;
  /** Visual "active" accent — current code dispatches directly, so hover/focus only. */
  active?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  ariaLabel?: string;
}

const RULE_STEP = 16;

export function DashedRuledCard({
  children,
  index,
  topBand,
  borderColor,
  spineColor,
  stampSlot,
  active = false,
  onClick,
  disabled,
  ariaLabel,
}: DashedRuledCardProps) {
  const isLeft = index === 0;
  const fallbackBorder = isLeft
    ? 'var(--color-violet-ink)'
    : 'rgba(76,29,149,0.5)';
  const fallbackBand = isLeft
    ? 'var(--color-violet-ink)'
    : 'var(--color-burgundy)';

  const finalBorder = borderColor ?? fallbackBorder;
  const finalBand = topBand ?? fallbackBand;

  const baseStyle: React.CSSProperties = {
    position: 'relative',
    width: '100%',
    border: `1.4px dashed ${finalBorder}`,
    borderTop: `3px solid ${finalBand}`,
    borderRadius: 2,
    padding: '8px 9px 9px',
    background: `repeating-linear-gradient(0deg, transparent 0 ${RULE_STEP - 1}px, rgba(76,29,149,0.07) ${RULE_STEP - 1}px ${RULE_STEP}px), #fdfbf3`,
    boxShadow: active
      ? '0 6px 12px -3px rgba(76,29,149,0.35), 0 0 0 2px rgba(76,29,149,0.18)'
      : '0 4px 8px -3px rgba(60,40,20,0.3)',
    cursor: onClick && !disabled ? 'pointer' : 'default',
    opacity: disabled ? 0.4 : 1,
    transition: 'box-shadow 150ms ease, transform 150ms ease',
    textAlign: 'left',
    color: 'inherit',
    font: 'inherit',
  };

  const innerSpine = spineColor ? (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        width: 6,
        background: spineColor,
        backgroundImage:
          'repeating-linear-gradient(0deg, transparent 0 5px, rgba(0,0,0,.15) 5px 6px)',
      }}
    />
  ) : null;

  const stampWrap = stampSlot ? (
    <div
      aria-hidden="true"
      style={{ position: 'absolute', top: -4, right: 4, zIndex: 2 }}
    >
      {stampSlot}
    </div>
  ) : null;

  const inner = (
    <>
      {innerSpine}
      {stampWrap}
      <div style={{ paddingLeft: spineColor ? 10 : 0 }}>{children}</div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={ariaLabel}
        style={baseStyle}
      >
        {inner}
      </button>
    );
  }

  return <div style={baseStyle}>{inner}</div>;
}
