/**
 * ExLibrisRow
 *
 * Tinted-paper row that hosts an ExLibrisBookplate on the left and an
 * eyebrow + serif title + italic sub on the right. Slightly tilted
 * (±0.4°, deterministic per rowId) with a warm inner-shadow accent ring
 * in the row's ink color — V22 "Exlibris · Getönt" ("tinted") anatomy.
 *
 * Pure presentation. Consuming Cards wire status, click handlers, and
 * the optional rightSlot (used by AdventureCard for its age-info (i)
 * button overlay).
 */

'use client';

import React from 'react';
import {
  ExLibrisBookplate,
  type ExLibrisStatus,
} from './ExLibrisBookplate';

export type ExLibrisRowId =
  | 'lite'
  | 'audio'
  | 'pdf'
  | 'adventure'
  | 'settings'
  | 'characters'
  | 'chapters'
  | 'video'
  | 'epub'
  | 'translation';

interface Palette {
  ink: string;
  bg: string;
  titleColor: string;
}

export const EXLIBRIS_PALETTE: Record<ExLibrisRowId, Palette> = {
  lite: { ink: '#7c3aed', bg: '#f4eef9', titleColor: '#3c1880' },
  audio: { ink: '#1d7f74', bg: '#e9f7f3', titleColor: '#0e3a3a' },
  pdf: { ink: '#4c1d95', bg: '#f5f1e3', titleColor: '#4c1d95' },
  adventure: { ink: '#c2410c', bg: '#fbeadc', titleColor: '#7c2d12' },
  settings: { ink: '#7c2d12', bg: '#f7ecdf', titleColor: '#7c2d12' },
  characters: { ink: '#9d174d', bg: '#fbe8ee', titleColor: '#831843' },
  chapters: { ink: '#312e81', bg: '#ece9f5', titleColor: '#312e81' },
  video: { ink: '#1e3a8a', bg: '#e7ecf6', titleColor: '#1e3a8a' },
  epub: { ink: '#14532d', bg: '#e6f0e4', titleColor: '#14532d' },
  translation: { ink: '#78350f', bg: '#f4ead7', titleColor: '#78350f' },
};

export const EXLIBRIS_TILT: Record<ExLibrisRowId, number> = {
  lite: -0.4,
  audio: 0.5,
  pdf: -0.4,
  adventure: 0.5,
  settings: -0.4,
  characters: 0.4,
  chapters: -0.5,
  video: 0.4,
  epub: -0.4,
  translation: 0.5,
};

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

const SERIF = '"Lora", Georgia, serif';
const SANS = '"Inter", system-ui, sans-serif';

export interface ExLibrisRowProps {
  rowId: ExLibrisRowId;
  /** Microcaps text on the bookplate (e.g. "LITE", "HÖRBUCH" — audiobook). */
  topLabel: string;
  /** Italic micro text on the bookplate's bottom (protagonist name or truncated book title). Null hides it. */
  plateSubtitle?: string | null;
  /** Uppercase eyebrow above the title (e.g. "Erinnerungsstück" — keepsake). */
  eyebrow: string;
  /** Row title in Lora medium serif. */
  title: string;
  /** Italic sub-line below the title. */
  sub: string;
  status: ExLibrisStatus;
  onClick?: () => void;
  /**
   * Visually de-emphasise the row without blocking interaction. Used by
   * AdventureCard when age-gated: the row still navigates to the detail
   * page (which carries the full age-gate banner) — the dimmed look + (i)
   * button just signal "not your normal call to action".
   */
  dimmed?: boolean;
  /** Optional content overlaid on the right side of the row (e.g. age-gate (i) button). */
  rightSlot?: React.ReactNode;
  /** Optional tooltip on the row container. */
  title_attr?: string;
}

export function ExLibrisRow({
  rowId,
  topLabel,
  plateSubtitle,
  eyebrow,
  title,
  sub,
  status,
  onClick,
  dimmed = false,
  rightSlot,
  title_attr,
}: ExLibrisRowProps) {
  const p = EXLIBRIS_PALETTE[rowId];
  const tilt = EXLIBRIS_TILT[rowId];

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      title={title_attr}
      onKeyDown={(e) => {
        if (!onClick) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      style={{
        position: 'relative',
        background: p.bg,
        padding: '14px 16px 14px 14px',
        transform: `rotate(${tilt}deg)`,
        borderRadius: 2,
        boxShadow: [
          '0 6px 12px -8px rgba(60,40,20,.24)',
          `inset 0 0 0 1px ${p.ink}33`,
          'inset 0 1px 0 rgba(255,255,255,.5)',
        ].join(','),
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        cursor: onClick ? 'pointer' : 'default',
        opacity: dimmed ? 0.7 : 1,
        outline: 'none',
        transition: 'box-shadow 160ms ease, transform 160ms ease',
      }}
      onMouseEnter={(e) => {
        if (!onClick) return;
        e.currentTarget.style.boxShadow = [
          '0 10px 20px -10px rgba(60,40,20,.34)',
          `inset 0 0 0 1px ${p.ink}59`,
          'inset 0 1px 0 rgba(255,255,255,.65)',
        ].join(',');
      }}
      onMouseLeave={(e) => {
        if (!onClick) return;
        e.currentTarget.style.boxShadow = [
          '0 6px 12px -8px rgba(60,40,20,.24)',
          `inset 0 0 0 1px ${p.ink}33`,
          'inset 0 1px 0 rgba(255,255,255,.5)',
        ].join(',');
      }}
      onFocus={(e) => {
        if (!onClick) return;
        e.currentTarget.style.boxShadow = [
          '0 10px 20px -10px rgba(60,40,20,.34)',
          `inset 0 0 0 1.5px ${p.ink}`,
          'inset 0 1px 0 rgba(255,255,255,.65)',
        ].join(',');
      }}
      onBlur={(e) => {
        if (!onClick) return;
        e.currentTarget.style.boxShadow = [
          '0 6px 12px -8px rgba(60,40,20,.24)',
          `inset 0 0 0 1px ${p.ink}33`,
          'inset 0 1px 0 rgba(255,255,255,.5)',
        ].join(',');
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
  );
}
