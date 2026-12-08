import React from 'react';

export interface WegeBarEntry {
  id: string;
  name: string;
  locked?: boolean;
  /** Lock tooltip ("Erst nach Beat 3 verfügbar", "available after beat 3"). */
  lockedHint?: string;
  /** Direct neighbour vs. jump-to-known. Only for aria/title. */
  isVisited?: boolean;
  isDirect?: boolean;
  /** Click dispatcher (e.g. takeMoveAction). */
  onClick?: () => void;
  disabled?: boolean;
}

interface WegeBarProps {
  label: string;
  entries: WegeBarEntry[];
}

/**
 * Atelier WegeBar: italic label ("Wege:", "paths:") + inline InkLink connections.
 * Open connections = solid 1.5 px violet-ink underline (clickable).
 * Locked = dashed muted underline (disabled).
 *
 * No container height of its own — renders inline in a flex-baseline wrapper.
 */
export function WegeBar({ label, entries }: WegeBarProps) {
  return (
    <>
      <span
        style={{
          fontFamily: 'Lora, serif',
          fontStyle: 'italic',
          fontSize: 11.5,
          color: 'var(--color-text-muted)',
          flexShrink: 0,
        }}
      >
        {label}
      </span>
      {entries.map((e) => (
        <WegeChip key={e.id} entry={e} />
      ))}
    </>
  );
}

function WegeChip({ entry }: { entry: WegeBarEntry }) {
  const { name, locked, lockedHint, onClick, disabled } = entry;
  const baseStyle: React.CSSProperties = {
    fontFamily: 'Lora, serif',
    fontStyle: 'italic',
    fontWeight: 500,
    fontSize: 13,
    color: locked ? 'var(--color-text-muted)' : 'var(--color-violet-ink)',
    paddingBottom: 1,
    opacity: locked ? 0.65 : 1,
    background: 'transparent',
    borderTop: 'none',
    borderLeft: 'none',
    borderRight: 'none',
    borderRadius: 0,
    borderBottom: locked
      ? '1px dashed var(--color-text-muted)'
      : '1.5px solid var(--color-violet-ink)',
    cursor: onClick && !disabled && !locked ? 'pointer' : 'default',
    padding: '0 0 1px 0',
    flexShrink: 0,
    maxWidth: '14ch',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    display: 'inline-block',
    verticalAlign: 'bottom',
  };

  if (onClick && !locked) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || locked}
        style={baseStyle}
        title={lockedHint ?? name}
      >
        {name}
      </button>
    );
  }

  return (
    <span style={baseStyle} title={lockedHint ?? name}>
      {name}
    </span>
  );
}
