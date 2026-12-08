'use client';

import React from 'react';

interface EnvelopeOpenedProps {
  /** Outer body width in px (default 260). */
  w?: number;
  /** Outer body height in px — excludes the lifted flap (default 150). */
  h?: number;
  /** Static rotation in degrees. */
  wobble?: number;
  /** Date label inside the "GEÖFFNET" ("opened") overlay stamp (e.g. "17 MAI"). */
  openedDateLabel?: string;
  /** Localised "GEÖFFNET" / "OPENED" word (German default: GEÖFFNET). */
  openedLabel?: string;
  className?: string;
}

/**
 * EnvelopeOpened — Mira Cards envelope with a torn-open flap.
 *
 * Used on the Hub-Page S2a (post-pack-open state). Shows the peeled-back
 * flap, two card tips peeking out of the body, broken wax seal halves,
 * and a "GEÖFFNET · DATUM" ("opened · date") angled overlay stamp.
 */
export function EnvelopeOpened({
  w = 260,
  h = 150,
  wobble = -2,
  openedDateLabel = '',
  openedLabel = 'GEÖFFNET',
  className,
}: EnvelopeOpenedProps) {
  const cream = '#f1e7d2';
  const fold = '#d9caa6';
  const insideTone = '#c9b88a';
  const ink = '#3c2818';
  const violetInk = '#4c1d95';
  const flapH = 56;

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        width: w,
        height: h + flapH,
        transform: `rotate(${wobble}deg)`,
      }}
    >
      {/* PEELED FLAP — leaning back up & over */}
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${w} ${flapH + 8}`}
        width={w}
        height={flapH + 8}
        style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
      >
        <polygon
          points={`8,${flapH} ${w - 8},${flapH} ${w / 2},4`}
          fill={fold}
          stroke="#b89c6c"
          strokeWidth="1"
        />
        <polygon
          points={`14,${flapH - 2} ${w - 14},${flapH - 2} ${w / 2},14`}
          fill={insideTone}
          opacity="0.7"
        />
        <line
          x1="8"
          y1={flapH}
          x2={w - 8}
          y2={flapH}
          stroke="#8a6f3a"
          strokeOpacity=".55"
          strokeWidth="1.2"
          strokeDasharray="3 2"
        />
      </svg>

      {/* ENVELOPE BODY */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 0,
          top: flapH,
          width: w,
          height: h,
          background: `linear-gradient(180deg, ${cream} 0%, #e9dcc0 100%)`,
          boxShadow:
            '0 18px 28px -14px rgba(60,40,20,.45), inset 0 1px 0 rgba(255,255,255,.5)',
          border: `1px solid ${fold}`,
          borderRadius: 2,
        }}
      />
      {/* Inside shadow rim at top of body — "open" look */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 1,
          top: flapH,
          width: w - 2,
          height: 10,
          background:
            'linear-gradient(180deg, rgba(80,50,20,.28) 0%, transparent 100%)',
        }}
      />

      {/* Faint address lines */}
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${w} ${h}`}
        width={w}
        height={h}
        style={{ position: 'absolute', left: 0, top: flapH }}
      >
        <line
          x1={w * 0.18}
          y1={h * 0.65}
          x2={w * 0.66}
          y2={h * 0.65}
          stroke={ink}
          strokeOpacity="0.18"
          strokeWidth="0.8"
          strokeDasharray="1 3"
        />
        <line
          x1={w * 0.18}
          y1={h * 0.78}
          x2={w * 0.52}
          y2={h * 0.78}
          stroke={ink}
          strokeOpacity="0.18"
          strokeWidth="0.8"
          strokeDasharray="1 3"
        />
      </svg>

      {/* Postage stamp top-right on body */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: flapH + 10,
          right: 14,
          width: 28,
          height: 34,
          padding: 2,
          background: '#fdfbf7',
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
            fontSize: 16,
            fontWeight: 600,
          }}
        >
          M
        </div>
      </div>

      {/* "GEÖFFNET · DATUM" ("opened · date") angled stamp overlay on body */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: flapH + h - 38,
          left: 14,
          padding: '3px 7px',
          transform: 'rotate(-7deg)',
          border: '1.2px solid rgba(76,29,149,.55)',
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 7.5,
          fontWeight: 700,
          letterSpacing: '0.24em',
          color: violetInk,
          background: 'rgba(253,251,247,.55)',
        }}
      >
        {openedLabel}
        {openedDateLabel ? ` · ${openedDateLabel}` : ''}
      </div>

      {/* TWO CARDS peeking out — extend above body top */}
      {[
        {
          tilt: -6,
          left: w * 0.27,
          top: flapH - 24,
          accent: '#caa14a',
          wash: 'radial-gradient(ellipse at 30% 30%, #d8eef5 0%, #5b9cb8 80%)',
        },
        {
          tilt: 7,
          left: w * 0.47,
          top: flapH - 16,
          accent: '#a06a18',
          wash: 'radial-gradient(ellipse at 30% 30%, #f4d2c4 0%, #c2410c 80%)',
        },
      ].map((c, i) => (
        <div
          key={i}
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: c.left,
            top: c.top,
            width: 56,
            height: 76,
            background: '#fdfbf7',
            border: `1.4px solid ${c.accent}`,
            borderRadius: 1.5,
            transform: `rotate(${c.tilt}deg)`,
            boxShadow: '0 6px 12px -3px rgba(60,40,20,.4)',
            zIndex: 1,
            padding: 3,
          }}
        >
          <div style={{ width: '100%', height: 44, background: c.wash }} />
          <div style={{ paddingTop: 3 }}>
            <div
              style={{
                height: 1.6,
                width: '78%',
                background: ink,
                opacity: 0.5,
                marginBottom: 2.5,
              }}
            />
            <div style={{ height: 1.4, width: '58%', background: ink, opacity: 0.4 }} />
          </div>
        </div>
      ))}

      {/* BROKEN WAX SEAL — two halves drifting apart */}
      <div
        aria-hidden="true"
        style={{ position: 'absolute', left: w * 0.5 - 26, top: flapH + h * 0.18 }}
      >
        <div
          style={{
            width: 22,
            height: 42,
            borderRadius: '22px 4px 4px 22px',
            background:
              'radial-gradient(circle at 75% 30%, #c75a36 0%, #9a3a20 60%, #6e2510 100%)',
            boxShadow:
              '0 3px 6px -2px rgba(60,20,10,.5), inset -2px 0 4px rgba(40,10,5,.5)',
            transform: 'rotate(-14deg)',
            position: 'relative',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 9,
              right: -2,
              fontFamily: 'Lora, serif',
              fontStyle: 'italic',
              fontWeight: 600,
              fontSize: 22,
              color: '#fdf2d8',
              opacity: 0.85,
              overflow: 'hidden',
              width: 11,
            }}
          >
            M
          </div>
        </div>
      </div>
      <div
        aria-hidden="true"
        style={{ position: 'absolute', left: w * 0.5 + 2, top: flapH + h * 0.22 }}
      >
        <div
          style={{
            width: 22,
            height: 42,
            borderRadius: '4px 22px 22px 4px',
            background:
              'radial-gradient(circle at 25% 30%, #c75a36 0%, #9a3a20 60%, #6e2510 100%)',
            boxShadow:
              '0 3px 6px -2px rgba(60,20,10,.5), inset 2px 0 4px rgba(40,10,5,.5)',
            transform: 'rotate(12deg)',
            position: 'relative',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 9,
              left: -3,
              fontFamily: 'Lora, serif',
              fontStyle: 'italic',
              fontWeight: 600,
              fontSize: 22,
              color: '#fdf2d8',
              opacity: 0.85,
              overflow: 'hidden',
              width: 13,
              textIndent: -10,
            }}
          >
            M
          </div>
        </div>
      </div>

      {/* Stray wax flakes */}
      {[
        { x: w * 0.5 - 14, y: flapH + h * 0.18 + 38, s: 4, rot: -22 },
        { x: w * 0.5 + 18, y: flapH + h * 0.18 + 30, s: 3, rot: 18 },
        { x: w * 0.5 - 4, y: flapH + h * 0.18 + 50, s: 2.5, rot: 8 },
      ].map((f, i) => (
        <div
          key={i}
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: f.x,
            top: f.y,
            width: f.s,
            height: f.s * 1.4,
            borderRadius: 1,
            background: '#9a3a20',
            transform: `rotate(${f.rot}deg)`,
            boxShadow: '0 1px 2px rgba(60,20,10,.5)',
          }}
        />
      ))}
    </div>
  );
}
