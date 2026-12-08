/**
 * ExLibrisCompositeCard
 *
 * Tinted-paper card that hosts an ExLibrisBookplate + title header in the
 * top section and arbitrary content (mini-bookplate grid, list, …) in the
 * sub-body. Shares the standalone ExLibrisRow's paper look (tilt, ink
 * ring, 2px radius), but extends downward so header + body read as one
 * sheet.
 *
 * The header itself is NOT a separate ExLibrisRow instance — duplicating
 * the inner markup here avoids the need for `!important` overrides to
 * strip the row's own bg/shadow/transform when nested.
 */

'use client';

import React from 'react';
import {
  ExLibrisBookplate,
  type ExLibrisStatus,
} from './ExLibrisBookplate';
import {
  EXLIBRIS_PALETTE,
  EXLIBRIS_TILT,
  type ExLibrisRowId,
} from './ExLibrisRow';

const SERIF = '"Lora", Georgia, serif';
const SANS = '"Inter", system-ui, sans-serif';

const LETTER: Record<ExLibrisRowId, string> = {
  lite: 'L',
  audio: 'H',
  pdf: 'P',
  adventure: 'A',
  settings: 'A',
  characters: 'P',
  chapters: 'K',
  video: 'V',
  epub: 'E',
  translation: 'Ü',
};

export interface ExLibrisCompositeCardProps {
  rowId: ExLibrisRowId;
  topLabel: string;
  plateSubtitle?: string | null;
  eyebrow: string;
  title: string;
  sub: string;
  status: ExLibrisStatus;
  onClick?: () => void;
  rightSlot?: React.ReactNode;
  title_attr?: string;
  /** Sub-body content rendered below the header inside the same tinted sheet. */
  children: React.ReactNode;
}

export function ExLibrisCompositeCard({
  rowId,
  topLabel,
  plateSubtitle,
  eyebrow,
  title,
  sub,
  status,
  onClick,
  rightSlot,
  title_attr,
  children,
}: ExLibrisCompositeCardProps) {
  const p = EXLIBRIS_PALETTE[rowId];
  const tilt = EXLIBRIS_TILT[rowId];

  const idleShadow = [
    '0 6px 12px -8px rgba(60,40,20,.24)',
    `inset 0 0 0 1px ${p.ink}33`,
    'inset 0 1px 0 rgba(255,255,255,.5)',
  ].join(',');
  const hoverShadow = [
    '0 10px 20px -10px rgba(60,40,20,.34)',
    `inset 0 0 0 1px ${p.ink}59`,
    'inset 0 1px 0 rgba(255,255,255,.65)',
  ].join(',');

  return (
    <div
      title={title_attr}
      style={{
        position: 'relative',
        background: p.bg,
        transform: `rotate(${tilt}deg)`,
        borderRadius: 2,
        boxShadow: idleShadow,
        transition: 'box-shadow 160ms ease, transform 160ms ease',
      }}
      onMouseEnter={(e) => {
        if (!onClick) return;
        e.currentTarget.style.boxShadow = hoverShadow;
      }}
      onMouseLeave={(e) => {
        if (!onClick) return;
        e.currentTarget.style.boxShadow = idleShadow;
      }}
    >
      {/* Header row */}
      <div
        onClick={onClick}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onKeyDown={(e) => {
          if (!onClick) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
        style={{
          padding: '14px 16px 14px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          cursor: onClick ? 'pointer' : 'default',
          outline: 'none',
        }}
      >
        <ExLibrisBookplate
          ink={p.ink}
          letter={LETTER[rowId]}
          topLabel={topLabel}
          subtitle={plateSubtitle ?? null}
          status={status}
        />

        <div style={{ flex: 1, minWidth: 0, paddingTop: 2 }}>
          <div
            style={{
              fontFamily: SANS,
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: '0.26em',
              textTransform: 'uppercase',
              color: p.ink,
              opacity: 0.85,
            }}
          >
            {eyebrow}
          </div>
          <div
            style={{
              fontFamily: SERIF,
              fontWeight: 500,
              fontSize: 19,
              lineHeight: 1.1,
              color: p.titleColor,
              marginTop: 4,
              letterSpacing: '-0.01em',
              textShadow: '0 1px 0 rgba(255,255,255,.6)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {title}
          </div>
          <div
            style={{
              marginTop: 5,
              fontFamily: SERIF,
              fontStyle: 'italic',
              fontSize: 12,
              color: p.titleColor,
              opacity: 0.7,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {sub}
          </div>
        </div>

        {rightSlot && (
          <div style={{ flexShrink: 0, marginLeft: 4 }}>{rightSlot}</div>
        )}
      </div>

      {/* Sub-body — separated by dashed divider in the row's ink colour */}
      <div
        style={{
          borderTop: `1px dashed ${p.ink}33`,
          padding: '12px 14px 14px 14px',
        }}
      >
        {children}
      </div>
    </div>
  );
}
