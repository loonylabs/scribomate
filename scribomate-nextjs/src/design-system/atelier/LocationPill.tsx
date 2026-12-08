import React from 'react';

interface LocationPillProps {
  name: string;
  /** Optional: full-pulse variant when a no-target verb is selected (LOOK/DARE). */
  pulse?: boolean;
  /** Action (e.g. "Sieh dich hier um", "look around here") — when set, the pill is clickable. */
  actionLabel?: string;
  onClick?: () => void;
  disabled?: boolean;
}

/**
 * Atelier LocationPill: violet-ink-filled rounded pill with a small
 * pin glyph + location name in italic Lora cream. In "pulse" mode (no-target
 * verb active) it animates + becomes clickable as the no-target verb dispatcher.
 */
export function LocationPill({
  name,
  pulse = false,
  actionLabel,
  onClick,
  disabled = false,
}: LocationPillProps) {
  const label = actionLabel ?? name;
  const baseStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    padding: '3px 8px 3px 7px',
    background: 'var(--color-violet-ink)',
    border: '1.4px solid var(--color-violet-ink)',
    borderRadius: 2,
    color: '#fef9ef',
    fontFamily: 'Lora, serif',
    fontStyle: 'italic',
    fontWeight: 500,
    fontSize: 12.5,
    lineHeight: 1.1,
    flexShrink: 0,
    maxWidth: '14ch',
    cursor: onClick && !disabled ? 'pointer' : 'default',
    opacity: disabled ? 0.5 : 1,
    boxShadow: pulse
      ? '0 0 0 0 rgba(76,29,149,0.6)'
      : '0 2px 4px -1px rgba(60,40,20,0.3), inset 0 1px 0 rgba(255,255,255,.15)',
    animation: pulse ? 'atelier-pin-pulse 1.8s ease-out infinite' : undefined,
  };

  const inner = (
    <>
      <PinGlyph />
      <span
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          minWidth: 0,
        }}
      >
        {label}
      </span>
    </>
  );

  if (onClick) {
    return (
      <>
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          style={baseStyle}
          aria-label={label}
        >
          {inner}
        </button>
        <PinPulseKeyframes />
      </>
    );
  }

  return (
    <>
      <span style={baseStyle} aria-label={label}>
        {inner}
      </span>
      {pulse && <PinPulseKeyframes />}
    </>
  );
}

function PinGlyph() {
  return (
    <svg
      aria-hidden="true"
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#fef9ef"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 22s7-7 7-12a7 7 0 1 0-14 0c0 5 7 12 7 12z" />
      <circle cx="12" cy="10" r="2.6" />
    </svg>
  );
}

function PinPulseKeyframes() {
  return (
    <style>{`
      @keyframes atelier-pin-pulse {
        0%   { box-shadow: 0 0 0 0   rgba(76,29,149,0.55); }
        70%  { box-shadow: 0 0 0 12px rgba(76,29,149,0);    }
        100% { box-shadow: 0 0 0 0   rgba(76,29,149,0);    }
      }
    `}</style>
  );
}
