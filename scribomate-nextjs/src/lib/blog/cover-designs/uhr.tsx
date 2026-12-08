/**
 * Uhr — cover design for "Wenn die Zeit fehlt (Kurz & Gut)".
 *
 * Light cyan gradient with a large analog clock top-right and a numerical
 * "X:YY" readout left.
 */

import type { CoverPalette } from './cover-config';
import { INK_PRIMARY, INK_SECONDARY } from './cover-config';

const W = 1200;
const H = 630;

interface Props {
  title: string;
  kicker: string;
  badge: string;
  palette: CoverPalette;
  locale: 'de' | 'en';
}

export function Uhr({ title, kicker, badge, palette, locale }: Props): React.ReactElement {
  // Clock center — top right
  const cx = 950;
  const cy = 230;
  const tickMarks = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    return {
      x1: cx + Math.cos(a) * 168,
      y1: cy + Math.sin(a) * 168,
      x2: cx + Math.cos(a) * 188,
      y2: cy + Math.sin(a) * 188,
    };
  });

  const readoutLabel = locale === 'de'
    ? 'so kurz dauert eine Geschichte'
    : 'a story takes only this long';

  return (
    <div
      style={{
        width: W,
        height: H,
        display: 'flex',
        position: 'relative',
        background: 'linear-gradient(135deg, #ecf9fe 0%, #cef3fe 100%)',
        overflow: 'hidden',
      }}
    >
      {/* Clock */}
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        style={{ position: 'absolute', top: 0, left: 0 }}
      >
        {/* Outer ring */}
        <circle cx={cx} cy={cy} r="190" fill="none" stroke={palette.color} strokeWidth="3" opacity="0.45" />
        {/* Inner ring */}
        <circle cx={cx} cy={cy} r="148" fill="none" stroke={palette.color} strokeWidth="2" opacity="0.3" />
        {/* Tick marks */}
        {tickMarks.map((t, i) => (
          <line
            key={i}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={palette.deep}
            strokeWidth="4"
          />
        ))}
        {/* Hour hand — pointing up to 12 */}
        <line
          x1={cx}
          y1={cy}
          x2={cx}
          y2={cy - 110}
          stroke={palette.deep}
          strokeWidth="6"
          strokeLinecap="round"
        />
        {/* Minute hand — pointing to ~10 minutes (toward 2 o'clock) */}
        <line
          x1={cx}
          y1={cy}
          x2={cx + 90}
          y2={cy + 45}
          stroke={palette.color}
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle cx={cx} cy={cy} r="9" fill={palette.deep} />
      </svg>

      {/* Badge — top left */}
      <div
        style={{
          position: 'absolute',
          top: 40,
          left: 60,
          display: 'flex',
          fontFamily: 'Inter',
          fontSize: 18,
          fontWeight: 700,
          letterSpacing: '0.22em',
          color: palette.deep,
          background: '#ffffff',
          padding: '10px 22px',
          borderRadius: 9999,
          border: `1px solid ${palette.color}55`,
        }}
      >
        {badge}
      </div>

      {/* Big numerical readout */}
      <div
        style={{
          position: 'absolute',
          top: 130,
          left: 60,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            display: 'flex',
            fontFamily: 'Lora',
            fontWeight: 500,
            fontSize: 200,
            lineHeight: 1,
            color: palette.deep,
            letterSpacing: '-0.04em',
          }}
        >
          3:47
        </div>
        <div
          style={{
            display: 'flex',
            fontFamily: 'Inter',
            fontSize: 22,
            color: palette.deep,
            opacity: 0.85,
            marginTop: 8,
          }}
        >
          {readoutLabel}
        </div>
      </div>

      {/* Title block — bottom */}
      <div
        style={{
          position: 'absolute',
          left: 60,
          right: 60,
          bottom: 60,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            display: 'flex',
            fontFamily: 'Lora',
            fontWeight: 500,
            fontSize: 54,
            lineHeight: 1.1,
            letterSpacing: '-0.01em',
            color: INK_PRIMARY,
            marginBottom: 14,
          }}
        >
          {title}
        </div>
        {kicker && (
          <div
            style={{
              display: 'flex',
              fontFamily: 'Inter',
              fontSize: 22,
              color: INK_SECONDARY,
              letterSpacing: '0.02em',
            }}
          >
            {kicker}
          </div>
        )}
      </div>
    </div>
  );
}
