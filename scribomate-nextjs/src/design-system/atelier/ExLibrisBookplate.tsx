/**
 * ExLibrisBookplate
 *
 * Cream-paper bookplate that sits at the left edge of an ExLibrisRow.
 * Double-bordered woodcut print look, tilted -1.5°, with a big italic
 * Lora initial in the row's ink color, a microcaps top label, an
 * optional subtitle (protagonist or truncated book title), and a small
 * rotated rubber-stamp overlay carrying the row's current status.
 *
 * Purely presentational — no context access, no business logic.
 * The status enum and label/tint maps are exported so the parent
 * ExLibrisRow can also tint its accent ring.
 */

'use client';

import React from 'react';

export type ExLibrisStatus =
  | 'idle'
  | 'ready'
  | 'running'
  | 'new'
  | 'gated'
  | 'failed';

const STAMP_LABEL: Record<ExLibrisStatus, string> = {
  idle: 'OFFEN',
  ready: 'BEREIT',
  running: 'IN ARBEIT',
  new: 'NEU',
  gated: 'AB 8 J.',
  failed: 'FEHLER',
};

const STAMP_TINT: Record<ExLibrisStatus, string> = {
  idle: '#92828d',
  ready: '#1a534e',
  running: '#b45309',
  new: '#b45309',
  gated: '#b54e2b',
  failed: '#b54e2b',
};

export interface ExLibrisBookplateProps {
  ink: string;
  letter: string;
  topLabel: string;
  subtitle?: string | null;
  status: ExLibrisStatus;
  active?: boolean;
}

const SERIF = '"Lora", Georgia, serif';
const SANS = '"Inter", system-ui, sans-serif';

export function ExLibrisBookplate({
  ink,
  letter,
  topLabel,
  subtitle,
  status,
  active = false,
}: ExLibrisBookplateProps) {
  const W = active ? 70 : 64;
  const H = active ? 88 : 80;
  const stampLabel = STAMP_LABEL[status];
  const stampTint = STAMP_TINT[status];

  return (
    <div
      style={{
        position: 'relative',
        width: W,
        height: H,
        flexShrink: 0,
        background: '#fcf6e3',
        backgroundImage: [
          'radial-gradient(circle at 22% 18%, rgba(110,80,40,.08) 0%, transparent 35%)',
          'radial-gradient(circle at 78% 70%, rgba(110,80,40,.06) 0%, transparent 40%)',
          'radial-gradient(circle at 50% 50%, transparent 60%, rgba(110,80,40,.05) 100%)',
        ].join(','),
        boxShadow:
          '0 3px 6px -2px rgba(60,40,20,.3), inset 0 0 0 1px rgba(110,80,40,.2)',
        transform: 'rotate(-1.5deg)',
        padding: 5,
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 4,
          border: `0.6px solid ${ink}`,
          opacity: 0.85,
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 8,
          border: `1.4px solid ${ink}`,
          opacity: 0.85,
        }}
      >
        <span style={cornerStyle(ink, 'tl')} />
        <span style={cornerStyle(ink, 'tr')} />
        <span style={cornerStyle(ink, 'bl')} />
        <span style={cornerStyle(ink, 'br')} />
      </div>

      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 0,
          right: 0,
          textAlign: 'center',
          fontFamily: SANS,
          fontSize: 5,
          fontWeight: 700,
          letterSpacing: '0.22em',
          color: ink,
          opacity: 0.9,
        }}
      >
        {topLabel}
      </div>

      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 22,
          left: '30%',
          right: '30%',
          height: 0.6,
          background: ink,
          opacity: 0.55,
        }}
      />

      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: 4,
          fontFamily: SERIF,
          fontStyle: 'italic',
          fontWeight: 500,
          fontSize: H * 0.5,
          color: ink,
          lineHeight: 1,
          textShadow: '0.5px 0.5px 0 rgba(0,0,0,0.06)',
        }}
      >
        {letter}
      </div>

      {subtitle && (
        <div
          style={{
            position: 'absolute',
            bottom: 11,
            left: 4,
            right: 4,
            textAlign: 'center',
            fontFamily: SERIF,
            fontStyle: 'italic',
            fontWeight: 500,
            fontSize: 7,
            color: ink,
            opacity: 0.85,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {subtitle}
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          bottom: -4,
          right: -8,
          padding: '2px 5px',
          border: `1px solid ${stampTint}`,
          color: stampTint,
          fontFamily: SANS,
          fontSize: 6,
          fontWeight: 700,
          letterSpacing: '0.2em',
          background: 'rgba(252,246,227,.78)',
          transform: 'rotate(-9deg)',
          opacity: 0.92,
          boxShadow: `inset 0 0 0 0.4px ${stampTint}66`,
          whiteSpace: 'nowrap',
        }}
      >
        {stampLabel}
      </div>
    </div>
  );
}

function cornerStyle(
  ink: string,
  pos: 'tl' | 'tr' | 'bl' | 'br',
): React.CSSProperties {
  const base: React.CSSProperties = {
    position: 'absolute',
    width: 6,
    height: 6,
    background: ink,
    transform: 'rotate(45deg)',
    opacity: 0.85,
  };
  if (pos === 'tl') return { ...base, top: -3, left: -3 };
  if (pos === 'tr') return { ...base, top: -3, right: -3 };
  if (pos === 'bl') return { ...base, bottom: -3, left: -3 };
  return { ...base, bottom: -3, right: -3 };
}
