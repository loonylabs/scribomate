'use client';

import React from 'react';
import { WaxSeal } from './WaxSeal';

interface EnvelopeProps {
  /** Outer width in px. */
  w?: number;
  /** Outer height in px. */
  h?: number;
  /** Static rotation in degrees (set to 0 + animate=true for the wobble loop). */
  wobble?: number;
  /** "M" or similar — single letter pressed into the wax. */
  sealLetter?: string;
  /** Drop-shadow under the envelope (off for already-flat presentations). */
  shadow?: boolean;
  /** Number of golden dust sparkles scattered on the flap. */
  dust?: number;
  /** When true, applies the miraWobble keyframe loop (3.4s ease-in-out). */
  animate?: boolean;
  className?: string;
}

/**
 * Envelope — Mira-Cards Briefumschlag-Visual.
 *
 * Creamy paper body with triangle flap, eyebrow label, postage stamp,
 * and a centred WaxSeal. Used on the Pack-closed and Hub screens.
 */
export function Envelope({
  w = 260,
  h = 170,
  wobble = -2,
  sealLetter = 'M',
  shadow = true,
  dust = 0,
  animate = false,
  className,
}: EnvelopeProps) {
  const cream = '#f1e7d2';
  const fold = '#d9caa6';
  const violetInk = '#4c1d95';
  const ink = '#3c2818';

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        width: w,
        height: h,
        transform: animate ? undefined : `rotate(${wobble}deg)`,
        animation: animate ? 'miraWobble 3.4s ease-in-out infinite' : undefined,
      }}
    >
      {/* Body */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background: `linear-gradient(180deg, ${cream} 0%, #e9dcc0 100%)`,
          boxShadow: shadow
            ? '0 18px 28px -14px rgba(60,40,20,.45), inset 0 1px 0 rgba(255,255,255,.5), inset 0 -2px 0 rgba(120,90,50,.18)'
            : 'none',
          borderRadius: 2,
          border: `1px solid ${fold}`,
        }}
      />

      {/* Triangle flap + crease lines + faint address lines */}
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${w} ${h}`}
        width={w}
        height={h}
        style={{ position: 'absolute', inset: 0, overflow: 'visible' }}
      >
        <polygon
          points={`6,8 ${w - 6},8 ${w / 2},${h * 0.62}`}
          fill={cream}
          stroke={fold}
          strokeWidth="1"
        />
        <line
          x1="6"
          y1="8"
          x2={w / 2}
          y2={h * 0.62}
          stroke={fold}
          strokeOpacity="0.55"
          strokeWidth="0.8"
          strokeDasharray="2 2"
        />
        <line
          x1={w - 6}
          y1="8"
          x2={w / 2}
          y2={h * 0.62}
          stroke={fold}
          strokeOpacity="0.55"
          strokeWidth="0.8"
          strokeDasharray="2 2"
        />
        <line
          x1="6"
          y1="8"
          x2="6"
          y2={h - 8}
          stroke={fold}
          strokeOpacity="0.35"
          strokeWidth="0.8"
          strokeDasharray="2 2"
        />
        <line
          x1={w - 6}
          y1="8"
          x2={w - 6}
          y2={h - 8}
          stroke={fold}
          strokeOpacity="0.35"
          strokeWidth="0.8"
          strokeDasharray="2 2"
        />
        <line
          x1={w * 0.18}
          y1={h * 0.78}
          x2={w * 0.68}
          y2={h * 0.78}
          stroke={ink}
          strokeOpacity="0.18"
          strokeWidth="0.8"
          strokeDasharray="1 3"
        />
        <line
          x1={w * 0.18}
          y1={h * 0.86}
          x2={w * 0.54}
          y2={h * 0.86}
          stroke={ink}
          strokeOpacity="0.18"
          strokeWidth="0.8"
          strokeDasharray="1 3"
        />
      </svg>

      {/* "MIRA · ATELIER" eyebrow top-left */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 14,
          left: 16,
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 8,
          fontWeight: 700,
          letterSpacing: '0.28em',
          color: violetInk,
          opacity: 0.78,
        }}
      >
        MIRA · ATELIER
      </div>

      {/* Postage stamp top-right (perforated edge, violet "M") */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 12,
          right: 14,
          width: 30,
          height: 36,
          padding: 2,
          background: '#fdfbf7',
          backgroundImage: 'radial-gradient(circle at 3px 3px, transparent 1.8px, #fdfbf7 2.2px)',
          backgroundSize: '6px 6px',
          boxShadow: '0 2px 4px -1px rgba(0,0,0,.2)',
          transform: 'rotate(6deg)',
        }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            background: violetInk,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#ede9fe',
            fontFamily: 'Lora, serif',
            fontStyle: 'italic',
            fontSize: 18,
            fontWeight: 600,
          }}
        >
          {sealLetter}
        </div>
      </div>

      {/* Wax seal centred on flap */}
      <div style={{ position: 'absolute', left: w / 2 - 22, top: h * 0.62 - 22 }}>
        <WaxSeal letter={sealLetter} size={44} rotate={-6} />
      </div>

      {/* Drifting golden dust sparkles */}
      {dust > 0 &&
        Array.from({ length: dust }).map((_, i) => {
          const x = (i * 47 + 23) % w;
          const y = (i * 71 + 13) % (h * 0.55);
          return (
            <div
              key={i}
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: x,
                top: y,
                width: 4,
                height: 4,
                borderRadius: '50%',
                background: '#d9b06b',
                boxShadow: '0 0 6px rgba(217,176,107,.7)',
                opacity: 0.7,
                animation: animate
                  ? `miraDustDrift 2.${4 + (i % 6)}s ease-in-out ${i * 0.18}s infinite`
                  : undefined,
              }}
            />
          );
        })}
    </div>
  );
}
