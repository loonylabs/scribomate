import React from 'react';

export interface VerbStampEntry {
  id: string;
  /** Large italic glyph (e.g. the first letter of the verb). */
  initial: string;
  /** Small uppercase label below it (3-6 characters). */
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}

interface VerbStampTrayProps {
  verbs: VerbStampEntry[];
  /** Tray colour at the top (default warm wood). */
  trayBg?: string;
  /** Tray colour at the bottom — for the gradient (default warm wood, slightly darker). */
  trayBg2?: string;
}

/**
 * Wax stamp tray: 6 verb stamps as pressed wax blocks
 * (rounded-[2px], violet-ink when inactive, mint-dark when active —
 * active looks "pressed in", inactive "raised").
 */
export function VerbStampTray({
  verbs,
  trayBg = '#d2b687',
  trayBg2 = '#bb9d63',
}: VerbStampTrayProps) {
  return (
    <div
      style={{
        background: trayBg,
        backgroundImage:
          `repeating-linear-gradient(0deg, transparent 0 8px, rgba(60,40,20,.06) 8px 9px), ` +
          `linear-gradient(180deg, ${trayBg} 0%, ${trayBg2} 100%)`,
        borderRadius: 2,
        border: '1.4px solid rgba(76,29,149,0.4)',
        padding: '8px 8px',
        display: 'grid',
        gridTemplateColumns: 'repeat(6, 1fr)',
        gap: 5,
        boxShadow: 'inset 0 2px 4px rgba(60,40,20,.18)',
      }}
    >
      {verbs.map((v) => (
        <VerbStamp key={v.id} verb={v} />
      ))}
    </div>
  );
}

function VerbStamp({ verb }: { verb: VerbStampEntry }) {
  const { initial, label, active, disabled, onClick, ariaLabel } = verb;
  const stampStyle: React.CSSProperties = {
    padding: '6px 0 5px',
    textAlign: 'center',
    border: `1.5px solid ${active ? 'var(--color-mint-dark)' : 'var(--color-violet-ink)'}`,
    background: active ? 'var(--color-mint-dark)' : 'var(--color-violet-ink)',
    backgroundImage: active
      ? 'radial-gradient(circle at 30% 25%, rgba(237,252,249,0.15) 0%, transparent 60%)'
      : 'radial-gradient(circle at 30% 25%, rgba(237,233,254,0.15) 0%, transparent 60%)',
    borderRadius: 2,
    boxShadow: active
      ? 'inset 0 2px 5px rgba(0,0,0,.35)'
      : '0 2px 0 rgba(60,40,20,.25), 0 3px 4px rgba(60,40,20,.18)',
    transform: active ? 'translateY(2px)' : 'translateY(0)',
    cursor: onClick && !disabled ? 'pointer' : 'default',
    opacity: disabled ? 0.5 : 1,
    transition: 'transform 120ms ease, box-shadow 120ms ease, background 120ms ease',
    width: '100%',
  };

  const inner = (
    <>
      <div
        style={{
          fontFamily: 'Lora, serif',
          fontStyle: 'italic',
          fontWeight: 500,
          fontSize: 16,
          color: active ? '#edfcf9' : '#ede9fe',
          lineHeight: 1,
        }}
      >
        {initial}
      </div>
      <div
        style={{
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 7.5,
          fontWeight: 700,
          letterSpacing: '0.18em',
          color: active ? '#edfcf9' : '#ede9fe',
          marginTop: 2,
          opacity: 0.85,
          textTransform: 'uppercase',
        }}
      >
        {label}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={ariaLabel ?? label}
        aria-pressed={active}
        style={stampStyle}
      >
        {inner}
      </button>
    );
  }

  return <div style={stampStyle}>{inner}</div>;
}
