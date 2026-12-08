/**
 * ExLibrisMiniPlate
 *
 * Small variant of the ExLibrisBookplate, sized for grids inside a
 * composite ExLibris card (e.g. one mini-plate per character in the
 * Personae card). Replaces the big italic Lora initial with an image
 * window — the parent passes any React node (typically a `<GDriveImage>`)
 * via the `image` slot, falling back to a placeholder letter when the
 * image is not available.
 *
 * Purely presentational — same status enum + stamp tints as the
 * full-size bookplate.
 */

'use client';

import React from 'react';
import type { ExLibrisStatus } from './ExLibrisBookplate';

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

const SERIF = '"Lora", Georgia, serif';
const SANS = '"Inter", system-ui, sans-serif';

export interface ExLibrisMiniPlateProps {
  ink: string;
  topLabel: string;
  subtitle?: string | null;
  status: ExLibrisStatus;
  /** Image to render in the plate's window. When null, shows a centred placeholder letter. */
  image?: React.ReactNode;
  /** Placeholder letter shown when `image` is null. */
  placeholderLetter?: string;
  /** Alternates tilt direction in a grid (`'right'` flips to +1.2°). */
  tilt?: 'left' | 'right';
  /** Caption shown below the plate (typically the character's first name). */
  caption?: string;
  /** Tooltip on the plate. */
  title?: string;
  onClick?: () => void;
}

export function ExLibrisMiniPlate({
  ink,
  topLabel,
  subtitle,
  status,
  image,
  placeholderLetter,
  tilt = 'left',
  caption,
  title,
  onClick,
}: ExLibrisMiniPlateProps) {
  const stampLabel = STAMP_LABEL[status];
  const stampTint = STAMP_TINT[status];
  const rotation = tilt === 'right' ? 1.2 : -1.2;

  return (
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
      title={title}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 4,
        cursor: onClick ? 'pointer' : 'default',
        outline: 'none',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: 54,
          height: 70,
          background: '#fcf6e3',
          boxShadow:
            '0 2px 4px -1px rgba(60,40,20,.28), inset 0 0 0 1px rgba(110,80,40,.18)',
          transform: `rotate(${rotation}deg)`,
          padding: 4,
        }}
      >
        {/* Inner border */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 3,
            border: `0.5px solid ${ink}`,
            opacity: 0.6,
          }}
        />
        {/* Outer border */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 6,
            border: `1px solid ${ink}`,
            opacity: 0.7,
          }}
        />

        {/* Top label — only when provided (Personae mini-plates pass "" to
            free up vertical space, since the parent row already labels them). */}
        {topLabel && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: 0,
              right: 0,
              textAlign: 'center',
              fontFamily: SANS,
              fontSize: 4.5,
              fontWeight: 700,
              letterSpacing: '0.22em',
              color: ink,
              opacity: 0.85,
            }}
          >
            {topLabel}
          </div>
        )}

        {/* Image window — moves up to fill the freed top space when there
            is no top-label. */}
        <div
          style={{
            position: 'absolute',
            top: topLabel ? 12 : 8,
            left: 8,
            right: 8,
            bottom: 18,
            overflow: 'hidden',
            background: 'rgba(110,80,40,.06)',
          }}
        >
          {image ?? (
            <div
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: ink,
                opacity: 0.4,
                fontFamily: SERIF,
                fontStyle: 'italic',
                fontSize: 24,
              }}
            >
              {placeholderLetter ?? '?'}
            </div>
          )}
        </div>

        {/* Subtitle (first name) */}
        {subtitle && (
          <div
            style={{
              position: 'absolute',
              bottom: 6,
              left: 2,
              right: 2,
              textAlign: 'center',
              fontFamily: SERIF,
              fontStyle: 'italic',
              fontWeight: 500,
              fontSize: 6.5,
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

        {/* Status stamp */}
        <div
          style={{
            position: 'absolute',
            bottom: -3,
            right: -6,
            padding: '1px 4px',
            border: `1px solid ${stampTint}`,
            color: stampTint,
            fontFamily: SANS,
            fontSize: 5,
            fontWeight: 700,
            letterSpacing: '0.18em',
            background: 'rgba(252,246,227,.82)',
            transform: 'rotate(-9deg)',
            boxShadow: `inset 0 0 0 0.4px ${stampTint}66`,
            whiteSpace: 'nowrap',
          }}
        >
          {stampLabel}
        </div>
      </div>

      {caption && (
        <div
          style={{
            fontFamily: SANS,
            fontSize: 11,
            color: 'var(--text-primary, #262626)',
            maxWidth: 64,
            textAlign: 'center',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {caption}
        </div>
      )}
    </div>
  );
}
